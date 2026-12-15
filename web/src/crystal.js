/* ============================================================================
 * TIANGONG · 天工 — Chapter 02「晶生 / CHRYSALIS」
 * Real-time SDF sculpture: signed-distance-field ray marching, thin-film
 * iridescence, procedural studio environment, reflective obsidian dais & SDF
 * soft shadows. Pure WebGL2, zero dependencies.
 *
 * API: mountCrystal(canvas, opts) -> { ready, setSeed, randomize, setMode,
 *      setPalette, setPaused, setAutoRotate, setView, dispose, ... }
 * ========================================================================== */

const VERT = `#version 300 es
precision highp float;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform vec2  uRes;
uniform float uTime;
uniform float uSeed;
uniform float uYaw;
uniform float uPitch;
uniform float uShift;
uniform int   uStyle;   // 0 glass, 1 gilded, 2 obsidian, 3 contour
uniform int   uDiag;    // 0 beauty, 1 clay, 2 normal
uniform int   uPalette; // 0 pearl, 1 ember, 2 jade
uniform int   uSS;      // 2 => 2x2 supersampling
uniform int   uSteps;
uniform float uExposure;

out vec4 fragColor;

#define PI  3.14159265359
#define TAU 6.28318530718
#define FLOOR_Y -1.02
#define FLOOR_R 40.0
#define CORE_Y 0.52
#define MAX_STEPS 160

// ----------------------------------------------------------------------------
// utilities
// ----------------------------------------------------------------------------
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float smax(float a, float b, float k) {
  return -smin(-a, -b, k);
}

// ----------------------------------------------------------------------------
// palette + seed parameters
// ----------------------------------------------------------------------------
vec3 palA() { // primary iridescence
  if (uPalette == 1) return vec3(1.00, 0.48, 0.16);
  if (uPalette == 2) return vec3(0.16, 0.96, 0.50);
  return vec3(0.02, 0.86, 0.92);
}
vec3 palB() { // secondary iridescence
  if (uPalette == 1) return vec3(1.00, 0.14, 0.10);
  if (uPalette == 2) return vec3(0.08, 0.40, 0.86);
  return vec3(0.48, 0.12, 1.00);
}
vec3 palC() { // warm core / rim
  if (uPalette == 1) return vec3(1.00, 0.80, 0.46);
  if (uPalette == 2) return vec3(0.96, 0.86, 0.50);
  return vec3(1.00, 0.64, 0.28);
}

struct Params {
  float twist0, twist1, twist2, twist3;
  float bend0, bend1, bend2, bend3;
  float off1, off2, off3;
  float warp;
};

Params getParams() {
  float s = uSeed * 0.1371 + 0.41;
  Params P;
  P.twist0 = 0.34 + 0.10 * sin(s * 2.10);
  P.twist1 = 0.56 + 0.12 * sin(s * 1.70 + 1.0);
  P.twist2 = 0.82 + 0.14 * sin(s * 2.30 + 2.0);
  P.twist3 = 1.05 + 0.12 * sin(s * 1.30 + 3.0);
  P.bend0 = 0.46 + 0.10 * sin(s * 1.30 + 0.4);
  P.bend1 = 0.58 + 0.12 * sin(s * 1.90 + 1.4);
  P.bend2 = 0.30 + 0.10 * sin(s * 2.70 + 2.4);
  P.bend3 = 0.95 + 0.16 * sin(s * 1.50 + 0.8);
  P.off1 = 0.21 + 0.13 * sin(s * 0.90 + 0.2);
  P.off2 = 0.43 + 0.13 * sin(s * 1.10 + 1.7);
  P.off3 = 0.15 + 0.11 * sin(s * 1.60 + 2.6);
  P.warp = 0.040 + 0.020 * sin(s * 1.50 + 0.8);
  return P;
}

vec3 warpP(vec3 p, Params P) {
  float s = uSeed * 0.37;
  vec3 w = p;
  w.x += P.warp * sin(p.y * 1.60 + p.z * 0.55 + s * 1.1);
  w.z += P.warp * cos(p.y * 1.35 + p.x * 0.60 + s * 1.7);
  w.y += 0.032 * sin(p.x * 1.80 + s * 0.7) * cos(p.z * 1.55 + s * 1.3);
  return w;
}

// ----------------------------------------------------------------------------
// petal SDF
// ----------------------------------------------------------------------------
float petalLayer(vec3 p, float N, float offset, float twist, vec2 c,
                 float theta, float Lh, float W, float T, float bend,
                 out float leaf, out float vn, out float un) {
  float ang = atan(p.z, p.x) + twist * p.y + offset;
  float sector = TAU / N;
  float k = floor(ang / sector + 0.5);
  float a = ang - k * sector;
  float r = length(p.xz);
  vec2 q = vec2(r * cos(a), p.y);
  float z = r * sin(a);

  vec2 d = q - c;
  vec2 L = vec2(cos(theta), sin(theta));
  vec2 Nn = vec2(-sin(theta), cos(theta));
  float u = dot(d, L);
  float n = dot(d, Nn) - bend * u * u;
  float t = clamp(u / Lh, -1.0, 1.0);
  float wscale = (0.55 + 0.45 * smoothstep(-1.0, 0.15, t)) * (0.48 + 0.52 * smoothstep(1.0, 0.22, t));
  float zn = z / W;
  // gentle ruffle + longitudinal fluting along the blade
  n += 0.020 * sin(z * 8.0 + u * 4.5 + uSeed * 0.8) * smoothstep(0.15, 0.85, abs(zn)) * (0.35 + 0.65 * smoothstep(-0.2, 0.9, t));
  n += 0.006 * sin(z * 27.0 + uSeed * 1.3) * smoothstep(0.05, 0.6, t);
  float leafRaw = length(vec2(u / Lh, z / (W * wscale))) - 1.0;
  float d2d = leafRaw * min(Lh, W);
  float thick = T * (0.34 + 0.66 * sqrt(max(0.0, 1.0 - t * t)));
  const float rr = 0.012;
  vec2 w = vec2(d2d + rr, abs(n) - thick + rr);
  float dist = min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - rr;
  leaf = leafRaw + 1.0;
  vn = z / W;
  un = t;
  return dist;
}

float sdOuter(vec3 p, Params P, out float leaf, out float vn, out float un) {
  return petalLayer(p, 7.0, 0.0, P.twist0, vec2(0.70, -0.36), 0.40, 1.04, 0.215, 0.024, P.bend0 + 0.04, leaf, vn, un);
}
float sdMid(vec3 p, Params P, out float leaf, out float vn, out float un) {
  return petalLayer(p, 9.0, P.off1, P.twist1, vec2(0.50, 0.02), 0.85, 0.92, 0.34, 0.023, P.bend1, leaf, vn, un);
}
float sdInner(vec3 p, Params P, out float leaf, out float vn, out float un) {
  return petalLayer(p, 11.0, P.off2, P.twist2, vec2(0.34, 0.08), 1.05, 0.64, 0.25, 0.020, P.bend2 * 0.5, leaf, vn, un);
}
float sdCrown(vec3 p, Params P, out float leaf, out float vn, out float un) {
  return petalLayer(p, 13.0, P.off3 + 0.22, P.twist3 * 0.85, vec2(0.37, 0.12), 1.28, 0.48, 0.160, 0.016, 0.34 + 0.08 * sin(uSeed), leaf, vn, un);
}
float sdStamen(vec3 p, Params P, out float leaf, out float vn, out float un) {
  return petalLayer(p, 13.0, P.off3, P.twist3 * 1.12, vec2(0.45, 0.42), 1.16, 0.36, 0.032, 0.011, P.bend3, leaf, vn, un);
}

float sdCore(vec3 p) {
  vec3 q = p - vec3(0.0, CORE_Y, 0.0);
  q.y /= 1.08;
  float d = length(q) - 0.345;
  d += 0.009 * sin(q.x * 19.0 + uSeed) * sin(q.y * 15.0 + 1.3) * sin(q.z * 17.0 + 2.1);
  return d * 0.95;
}

// orbit ring
float sdRing(vec3 p) {
  // a slim celestial orbit thread; kept off-centre so it reads as a halo behind the bloom
  vec3 q = p - vec3(0.0, 0.55, 0.0);
  q.xy = rot(1.28) * q.xy;
  q.xz = rot(0.78 + uTime * 0.045) * q.xz;
  float R = 2.05;
  float d = length(vec2(length(q.xz) - R, q.y)) - 0.010;
  return d;
}

float sdOcta(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}

vec3 orbPos(int i) {
  float fi = float(i);
  if (i >= 7) {
    float a = fi * 2.39996 + uSeed * 1.213 + 2.0;
    float rr = 0.70 + 0.42 * hash11(fi * 3.17 + uSeed * 1.71 + 0.3);
    float y = 0.28 + 0.62 * hash11(fi * 5.73 + uSeed * 2.33 + 0.7);
    y += 0.04 * sin(uTime * 0.8 + fi * 1.4);
    a += 0.12 * sin(uTime * 0.45 + fi * 2.1);
    return vec3(cos(a) * rr, y, sin(a) * rr);
  }
  float a = fi * 2.39996 + uSeed * 0.712 + 0.5;
  float rr = 1.58 + 0.62 * hash11(fi * 3.17 + uSeed * 1.71 + 0.3);
  float y = -0.35 + 1.85 * hash11(fi * 5.73 + uSeed * 2.33 + 0.7);
  y += 0.07 * sin(uTime * 0.55 + fi * 1.4);
  a += 0.08 * sin(uTime * 0.33 + fi * 2.1);
  return vec3(cos(a) * rr, y, sin(a) * rr);
}
float orbRadius(int i) {
  float fi = float(i);
  if (i >= 7) return 0.011 + 0.013 * hash11(fi * 2.9 + uSeed * 0.7 + 0.1);
  if (i < 3) return 0.020 + 0.020 * hash11(fi * 2.3 + uSeed * 0.9 + 0.2);
  return 0.028 + 0.026 * hash11(fi * 4.7 + uSeed * 1.3 + 0.5);
}

// main SDF: returns (distance, material id)
// 1 outer gold, 2 mid glass, 3 inner glass, 4 stamen gold, 5 core,
// 6 orbit ring, 7 pearls, 8 gold octahedra
vec2 map(vec3 p) {
  Params P = getParams();
  vec3 w = warpP(p, P);
  float leaf, vn, un;
  float dO = sdOuter(w, P, leaf, vn, un);
  vec2 res = vec2(dO, 1.0);
  float dM = sdMid(w, P, leaf, vn, un);
  if (dM < res.x) res = vec2(dM, 2.0);
  float dI = sdInner(w, P, leaf, vn, un);
  if (dI < res.x) res = vec2(dI, 3.0);
  float dS = sdStamen(w, P, leaf, vn, un);
  if (dS < res.x) res = vec2(dS, 4.0);
  float dK = sdCrown(w, P, leaf, vn, un);
  if (dK < res.x) res = vec2(dK, 9.0);
  float dC = sdCore(p);
  if (dC < res.x) res = vec2(dC, 5.0);
  // (orbit ring removed for a cleaner silhouette)
  for (int i = 0; i < 12; i++) {
    vec3 o = orbPos(i);
    float rad = orbRadius(i);
    float d;
    if (i < 3) d = length(p - o) - rad;
    else if (i < 7) d = sdOcta(p - o, rad * 1.25);
    else d = length(p - o) - rad;
    if (d < res.x) res = vec2(d, i < 3 ? 7.0 : (i < 7 ? 8.0 : 10.0));
  }
  return res;
}

vec3 calcNormal(vec3 p) {
  const float e = 0.0018;
  vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * map(p + k.xyy * e).x +
    k.yyx * map(p + k.yyx * e).x +
    k.yxy * map(p + k.yxy * e).x +
    k.xxx * map(p + k.xxx * e).x
  );
}

float softShadow(vec3 ro, vec3 rd, float tmin, float tmax, float k, int steps) {
  float res = 1.0;
  float t = tmin;
  for (int i = 0; i < 32; i++) {
    if (i >= steps) break;
    float h = map(ro + rd * t).x;
    res = min(res, k * h / t);
    t += clamp(h, 0.025, 0.35);
    if (res < 0.005 || t > tmax) break;
  }
  return clamp(res, 0.0, 1.0);
}

float calcAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 0; i < 5; i++) {
    float h = 0.018 + 0.11 * float(i);
    float d = map(p + n * h).x;
    occ += (h - d) * sca;
    sca *= 0.72;
  }
  return clamp(1.0 - 1.65 * occ, 0.0, 1.0);
}

vec2 traceScene(vec3 ro, vec3 rd, float tmax, int steps) {
  // bounding sphere around sculpture
  vec3 ce = vec3(0.0, 0.28, 0.0);
  vec3 oc = ro - ce;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - 2.55 * 2.55;
  float h = b * b - c;
  if (h < 0.0) return vec2(-1.0, 0.0);
  h = sqrt(h);
  float t = max(0.0, -b - h);
  float tEnd = min(tmax, -b + h);
  if (t > tEnd) return vec2(-1.0, 0.0);
  for (int i = 0; i < MAX_STEPS; i++) {
    if (i >= steps) break;
    vec3 p = ro + rd * t;
    vec2 hh = map(p);
    if (hh.x < 0.0014 * t + 0.0006) return vec2(t, hh.y);
    t += max(hh.x * 0.72, 0.0012);
    if (t > tEnd) break;
  }
  return vec2(-1.0, 0.0);
}

// ----------------------------------------------------------------------------
// environment & lighting
// ----------------------------------------------------------------------------
const vec3 LKEY  = vec3(-0.5007, 0.7575, 0.4172); // normalized (-0.55, 0.78, 0.55)
const vec3 LCOOL = vec3(0.7247, 0.3221, -0.6084); // normalized (0.75, 0.33, -0.62)
const vec3 LFILL = vec3(0.3574, -0.4567, 0.8145); // normalized (0.35, -0.45, 0.82)

vec3 envColor(vec3 rd) {
  vec3 base = mix(vec3(0.0025, 0.0045, 0.0075), vec3(0.008, 0.013, 0.020), smoothstep(-0.55, 0.75, rd.y));
  base += vec3(0.012, 0.005, 0.020) * smoothstep(0.15, 0.95, rd.y * 0.5 + 0.5);
  // warm key (upper-left front), narrow and hot
  float k = max(dot(rd, LKEY), 0.0);
  base += vec3(1.00, 0.82, 0.60) * (pow(k, 60.0) * 11.0 + pow(k, 12.0) * 0.30 + pow(k, 3.0) * 0.025);
  // cool rim (right-back)
  float c = max(dot(rd, LCOOL), 0.0);
  base += vec3(0.26, 0.58, 1.00) * (pow(c, 46.0) * 6.8 + pow(c, 9.0) * 0.20);
  // violet-magenta accent low
  float a = max(dot(rd, vec3(0.611, -0.208, 0.764)), 0.0);
  base += vec3(0.66, 0.22, 0.74) * (pow(a, 16.0) * 0.9 + pow(a, 5.0) * 0.05);
  // teal horizon
  base += vec3(0.10, 0.20, 0.24) * exp(-pow((rd.y + 0.05) * 4.5, 2.0)) * 0.14;
  // slim studio strips for crisp glass highlights
  float az = atan(rd.z, rd.x);
  float el = asin(clamp(rd.y, -1.0, 1.0));
  float stripWarm = smoothstep(0.12, 0.025, abs(az - 2.44)) * smoothstep(0.50, 0.16, abs(el - 0.80));
  float stripCool = smoothstep(0.14, 0.03, abs(az + 0.70)) * smoothstep(0.58, 0.18, abs(el - 0.36));
  base += vec3(1.00, 0.84, 0.62) * stripWarm * 3.2;
  base += vec3(0.40, 0.78, 1.00) * stripCool * 2.8;
  base += vec3(0.70, 0.86, 1.00) * smoothstep(0.86, 0.99, rd.y) * 1.6;
  return base;
}

vec3 envAvg() { return vec3(0.07, 0.09, 0.115); }

vec3 keyColor() { return vec3(1.00, 0.84, 0.64) * 3.2; }
vec3 coolColor() { return vec3(0.42, 0.74, 1.00) * 2.8; }

vec3 tonemap(vec3 x) {
  x *= uExposure;
  x = max(x, 0.0);
  vec3 c = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  return clamp(c, 0.0, 1.0);
}

// ----------------------------------------------------------------------------
// materials
// ----------------------------------------------------------------------------
vec3 shadeMetal(vec3 p, vec3 N, vec3 rd, float ao, float shadow, vec3 f0, float rough, float phase) {
  vec3 V = -rd;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  vec3 R = reflect(rd, N);
  vec3 refl = mix(envColor(R), envAvg(), rough * 0.5) * (0.55 + 0.45 * ao);
  vec3 F = f0 + (vec3(1.0) - f0) * pow(1.0 - ndv, 5.0);
  vec3 col = refl * F;
  // direct key specular (GGX-ish blob)
  vec3 H = normalize(LKEY + V);
  float nh = max(dot(N, H), 0.0);
  float spec = pow(nh, mix(200.0, 26.0, rough)) * mix(0.60, 0.20, rough) + pow(nh, 10.0) * 0.04;
  col += keyColor() * spec * F * (0.3 + 0.7 * shadow) * 1.5;
  vec3 H2 = normalize(LCOOL + V);
  col += coolColor() * pow(max(dot(N, H2), 0.0), 100.0) * F * (0.35 + 0.65 * ao) * 0.85;
  // ambient / fill
  col += vec3(0.20, 0.17, 0.16) * f0 * (0.25 + 0.75 * max(N.y, 0.0)) * (0.25 + 0.75 * ao) * 0.5;
  // thin-film oxide sheen at grazing angles
  vec3 film = 0.5 + 0.5 * cos(TAU * (ndv * 1.6 + phase + 0.2) + vec3(0.0, 2.0, 4.2));
  vec3 irid = mix(palA(), palB(), film.r) * (0.5 + 0.7 * film.g);
  col += irid * f0 * (0.04 + 0.30 * pow(1.0 - ndv, 3.0)) * ao;
  return col;
}

vec3 shadeDarkGlass(vec3 p, vec3 N, vec3 rd, float ao, float shadow, vec3 tint, float leaf, float vn, float un, float phase) {
  vec3 V = -rd;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fresPow = pow(1.0 - ndv, 5.0);
  float F = 0.07 + 0.93 * fresPow;
  vec3 R = reflect(rd, N);
  vec3 refl = envColor(R) * (0.62 + 0.38 * ao);
  float coreD = length(p - vec3(0.0, CORE_Y, 0.0));
  float coreGlow = exp(-coreD * 2.10);
  float filmPhase = ndv * 2.1 + phase * 1.4 + dot(p, vec3(0.26, 0.19, 0.29));
  vec3 film = 0.5 + 0.5 * cos(TAU * filmPhase + vec3(0.0, 2.1, 4.2));
  vec3 irid = mix(palA(), palB(), smoothstep(0.12, 0.88, film.r));
  irid = mix(irid, tint * 1.7, 0.42);
  irid = mix(irid, palC(), 0.16 * film.b);
  float ndl = max(dot(N, LKEY), 0.0);
  // deep glass body, tinted by the petal layer
  vec3 body = tint * (0.014 + 0.06 * ndl) * (0.35 + 0.65 * ao);
  // mirror-like environment reflection
  vec3 col = vec3(0.007, 0.011, 0.015) + body + refl * (F * 1.35 + 0.09);
  // oil-slick iridescence
  col += irid * (0.020 + 0.78 * fresPow + 0.045 * pow(ndl, 1.6)) * (0.55 + 0.45 * ao);
  // cold rim + warm core fire
  col += vec3(0.42, 0.74, 1.00) * pow(1.0 - ndv, 2.4) * 0.32 * ao;
  vec3 inner = mix(palC(), vec3(1.0, 0.90, 0.72), 0.26) * (1.15 * coreGlow * coreGlow + 0.11 * coreGlow) * (0.60 + 0.40 * ao);
  col += inner * 0.26;
  // crisp key & rim highlights
  vec3 H = normalize(LKEY + V);
  col += keyColor() * pow(max(dot(N, H), 0.0), 140.0) * 1.3 * (0.4 + 0.6 * ao);
  col += keyColor() * pow(max(dot(N, H), 0.0), 700.0) * 1.6 * (0.4 + 0.6 * ao);
  vec3 H2 = normalize(LCOOL + V);
  col += coolColor() * pow(max(dot(N, H2), 0.0), 130.0) * 0.45 * ao;
  // gold filigree: rim + spine + side veins + tip
  float rimMask = smoothstep(0.875, 0.98, leaf);
  float spine = (1.0 - smoothstep(0.009, 0.036, abs(vn))) * smoothstep(0.2, 0.55, leaf) * (1.0 - smoothstep(0.86, 0.97, leaf));
  float sideVein = (1.0 - smoothstep(0.008, 0.030, abs(abs(vn) - 0.43))) * smoothstep(0.32, 0.62, leaf) * (1.0 - smoothstep(0.80, 0.94, leaf));
  float tip = smoothstep(0.875, 0.99, un) * 0.8;
  float gm = clamp(rimMask + spine * 0.95 + sideVein * 0.72 + tip, 0.0, 1.0);
  if (gm > 0.001) {
    vec3 gold = shadeMetal(p, N, rd, ao, shadow, vec3(1.0, 0.78, 0.36), 0.16, phase + 0.3);
    col = mix(col, gold, smoothstep(0.08, 0.78, gm));
  }
  return col;
}

vec3 shadeSmokedGlass(vec3 p, vec3 N, vec3 rd, float ao, float shadow, vec3 tint, float leaf, float vn, float un, float phase) {
  vec3 V = -rd;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fresPow = pow(1.0 - ndv, 5.0);
  float F = 0.055 + 0.945 * fresPow;
  vec3 R = reflect(rd, N);
  vec3 refl = envColor(R);
  vec3 T = refract(rd, N, 1.0 / 1.46);
  vec3 refr = envColor(T);
  float coreD = length(p - vec3(0.0, CORE_Y, 0.0));
  float coreGlow = exp(-coreD * 2.10);
  float filmPhase = ndv * 2.05 + phase * 1.4 + dot(p, vec3(0.26, 0.19, 0.29));
  vec3 film = 0.5 + 0.5 * cos(TAU * filmPhase + vec3(0.0, 2.1, 4.2));
  vec3 irid = mix(palA(), palB(), smoothstep(0.12, 0.88, film.r));
  irid = mix(irid, tint * 1.85, 0.42);
  irid = mix(irid, palC(), 0.17 * film.b);
  float ndl = max(dot(N, LKEY), 0.0);
  // smoked body, deeply tinted by the petal layer
  vec3 body = tint * (0.05 + 0.23 * ndl) * (0.28 + 0.72 * ao);
  // light arriving from behind / through the thin edge
  vec3 trans = (refr * 0.17 + irid * 0.11 + palA() * 0.02) * (0.45 + 0.55 * ao) * 0.42;
  // composite: dark glass + env reflection + iridescent sheen
  vec3 col = body + trans * (1.0 - F) * 0.65 + refl * (0.05 + F * 0.95);
  col += irid * (0.025 + 0.9 * fresPow + 0.055 * pow(ndl, 1.6)) * (0.55 + 0.45 * ao);
  // warm inner fire from the seed
  vec3 inner = mix(palC(), vec3(1.0, 0.90, 0.72), 0.26) * (1.15 * coreGlow * coreGlow + 0.11 * coreGlow) * (0.60 + 0.40 * ao);
  col += inner * 0.44;
  // luminous rim
  vec3 rimTint = mix(palA(), palB(), 0.5 + 0.5 * sin(filmPhase * 2.6 + uSeed));
  col += (rimTint * 0.72 + coolColor() * 0.08) * pow(1.0 - ndv, 3.0) * 0.50 * ao;
  // crisp highlights (kept tight so the body colour survives)
  vec3 H = normalize(LKEY + V);
  col += keyColor() * pow(max(dot(N, H), 0.0), 420.0) * 2.6 * (0.4 + 0.6 * ao);
  col += keyColor() * pow(max(dot(N, H), 0.0), 60.0) * 0.02 * (0.4 + 0.6 * ao);
  vec3 H2 = normalize(LCOOL + V);
  col += coolColor() * pow(max(dot(N, H2), 0.0), 140.0) * 0.75 * ao;
  // gold filigree: rim + spine + side veins + tip
  float rimMask = smoothstep(0.885, 0.985, leaf);
  float spine = (1.0 - smoothstep(0.009, 0.034, abs(vn))) * smoothstep(0.2, 0.55, leaf) * (1.0 - smoothstep(0.86, 0.97, leaf));
  float sideVein = (1.0 - smoothstep(0.008, 0.030, abs(abs(vn) - 0.43))) * smoothstep(0.32, 0.62, leaf) * (1.0 - smoothstep(0.80, 0.94, leaf));
  float tip = smoothstep(0.885, 0.99, un) * 0.75;
  float gm = clamp(rimMask + spine * 0.9 + sideVein * 0.65 + tip, 0.0, 1.0);
  if (gm > 0.001) {
    vec3 gold = shadeMetal(p, N, rd, ao, shadow, vec3(1.0, 0.76, 0.33), 0.16, phase + 0.3);
    col = mix(col, gold, smoothstep(0.10, 0.80, gm));
  }
  return col;
}

// compact shading of whatever is seen through a glass petal
vec3 shadeBehind(vec3 p, vec3 N, vec3 rd, float mat) {
  float ndv = clamp(dot(N, -rd), 0.0, 1.0);
  if (mat == 5.0) return mix(vec3(1.0, 0.48, 0.14), vec3(1.0, 0.92, 0.72), 0.5) * (3.0 + 1.5 * ndv);
  if (mat == 10.0) return mix(palC(), vec3(1.0, 0.94, 0.80), 0.5) * 3.2;
  if (mat == 7.0) return mix(vec3(1.0, 0.60, 0.30), vec3(1.0, 0.92, 0.80), 0.5) * 1.7;
  if (mat == 1.0 || mat == 4.0 || mat == 6.0 || mat == 8.0) {
    vec3 R2 = reflect(rd, N);
    vec3 F2 = vec3(1.0, 0.72, 0.32);
    return envColor(R2) * F2 * 1.3 + vec3(1.0, 0.58, 0.22) * 0.18 * (0.4 + 0.6 * ndv);
  }
  vec3 R2 = reflect(rd, N);
  vec3 T2 = refract(rd, N, 1.0 / 1.46);
  return envColor(T2) * 0.55 + envColor(R2) * 0.25 + mix(palA(), palB(), 0.5 + 0.5 * sin(p.x * 7.0 + p.y * 6.0 + uSeed)) * 0.32;
}

vec3 shadeGlass(vec3 p, vec3 N, vec3 rd, float ao, float shadow, vec3 tint, float leaf, float vn, float un, float phase) {
  vec3 V = -rd;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fresPow = pow(1.0 - ndv, 5.0);
  float F = 0.045 + 0.955 * fresPow;
  vec3 R = reflect(rd, N);
  vec3 refl = envColor(R) * (0.72 + 0.28 * ao);
  vec3 T = refract(rd, N, 1.0 / 1.46);
  vec3 refr = envColor(T) * (0.6 + 0.4 * ao);
  // real transmission: hunt the next surface behind this petal
  vec3 transRay = refr * 0.72;
  if (dot(T, T) > 0.01) {
    vec2 hit2 = traceScene(p - N * 0.018, T, 5.2, 42);
    if (hit2.x > 0.0) {
      vec3 hp = p - N * 0.018 + T * hit2.x;
      vec3 hn = calcNormal(hp);
      vec3 behind = shadeBehind(hp, hn, T, hit2.y);
      vec3 absorb = exp(-hit2.x * vec3(0.85, 0.42, 0.34));
      transRay = (behind * absorb + envColor(T) * 0.10) * mix(vec3(1.0), tint * 2.4, 0.40);
    }
  }
  float coreD = length(p - vec3(0.0, CORE_Y, 0.0));
  float coreGlow = exp(-coreD * 2.10);
  // structural thin-film colour: teal ↔ violet, tinted by each petal layer
  float filmPhase = ndv * 1.95 + phase * 1.4 + dot(p, vec3(0.26, 0.19, 0.29));
  vec3 film = 0.5 + 0.5 * cos(TAU * filmPhase + vec3(0.0, 2.1, 4.2));
  vec3 irid = mix(palA(), palB(), smoothstep(0.12, 0.88, film.r));
  irid = mix(irid, tint * 1.7, 0.40);
  irid = mix(irid, palC(), 0.22 * film.b);
  float ndl = max(dot(N, LKEY), 0.0);
  // deep coloured body (kept dark so speculars & gold read)
  vec3 body = tint * 1.05 * (0.025 + 0.60 * ndl) * (0.22 + 0.78 * ao);
  body += irid * (0.035 + 0.34 * ndl) * (0.25 + 0.75 * ao);
  // light transmitted through the shell
  vec3 trans = (transRay * 0.72 + irid * 0.26 + tint * palA() * 0.18) * 0.68;
  // warm inner glow near the seed
  vec3 inner = mix(palC(), vec3(1.0, 0.90, 0.72), 0.28) * (1.35 * coreGlow * coreGlow + 0.12 * coreGlow) * (0.60 + 0.40 * ao);
  vec3 col = (body * 0.92 + trans * (1.0 - F) * 0.82 + refl * F * 1.05 + inner * 0.52) * 0.60;
  // iridescent sheen
  col += irid * (0.035 + 1.15 * fresPow + 0.10 * pow(ndl, 1.5));
  // luminous rim
  vec3 rimTint = mix(palA(), palB(), 0.5 + 0.5 * sin(filmPhase * 2.6 + uSeed));
  col += (rimTint * 0.85 + coolColor() * 0.14) * pow(1.0 - ndv, 3.0) * 0.52 * ao;
  // crisp highlights
  vec3 H = normalize(LKEY + V);
  col += keyColor() * pow(max(dot(N, H), 0.0), 420.0) * 7.5 * (0.4 + 0.6 * ao);
  col += keyColor() * pow(max(dot(N, H), 0.0), 48.0) * 0.07 * (0.4 + 0.6 * ao);
  vec3 H2 = normalize(LCOOL + V);
  col += coolColor() * pow(max(dot(N, H2), 0.0), 140.0) * 2.6 * ao;
  // gold filigree: rim + spine + side veins + tip
  float rimMask = smoothstep(0.885, 0.985, leaf);
  float spine = (1.0 - smoothstep(0.009, 0.034, abs(vn))) * smoothstep(0.2, 0.55, leaf) * (1.0 - smoothstep(0.86, 0.97, leaf));
  float sideVein = (1.0 - smoothstep(0.008, 0.030, abs(abs(vn) - 0.43))) * smoothstep(0.32, 0.62, leaf) * (1.0 - smoothstep(0.80, 0.94, leaf));
  float tip = smoothstep(0.885, 0.99, un) * 0.75;
  float gm = clamp(rimMask + spine * 0.85 + sideVein * 0.62 + tip, 0.0, 1.0);
  if (gm > 0.001) {
    vec3 gold = shadeMetal(p, N, rd, ao, shadow, vec3(1.0, 0.75, 0.32), 0.16, phase + 0.3);
    col = mix(col, gold, smoothstep(0.10, 0.80, gm));
  }
  return col;
}

vec3 shadeCore(vec3 p, vec3 N, vec3 rd, float ao) {
  vec3 V = -rd;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  vec3 q = p - vec3(0.0, CORE_Y, 0.0);
  float sw = 0.5 + 0.5 * sin(q.x * 19.0 + sin(q.y * 14.0 + q.z * 9.0) * 1.6 + uSeed * 0.4);
  float sw2 = 0.5 + 0.5 * sin(q.y * 27.0 + q.z * 21.0 + uSeed);
  vec3 em = mix(vec3(1.0, 0.24, 0.03), vec3(1.0, 0.90, 0.64), sw);
  em = mix(em, palC() * 0.9, 0.2 * sw2);
  vec3 col = em * (2.4 + 6.4 * pow(sw, 2.0) + 0.8 * sw2);
  vec3 R = reflect(rd, N);
  col += envColor(R) * (0.10 + 0.55 * pow(1.0 - ndv, 3.0)) * ao;
  col += palA() * pow(1.0 - ndv, 2.0) * 0.35;
  return col;
}

vec3 shadeOrb(vec3 p, vec3 N, vec3 rd, float ao, float gold) {
  vec3 V = -rd;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  if (gold > 0.5) {
    vec3 g = shadeMetal(p, N, rd, ao, 1.0, vec3(1.0, 0.78, 0.36), 0.14, 0.6);
    return g + palC() * (0.22 + 0.45 * pow(1.0 - ndv, 2.0));
  }
  // pearl / glass droplet
  vec3 R = reflect(rd, N);
  vec3 refl = envColor(R);
  vec3 em = mix(vec3(1.0, 0.62, 0.32), vec3(1.0, 0.92, 0.80), 0.5 + 0.5 * sin(p.x * 31.0 + p.y * 27.0 + p.z * 23.0));
  float fres = 0.08 + 0.92 * pow(1.0 - ndv, 5.0);
  return refl * fres * 1.2 + em * (0.50 + 1.7 * pow(1.0 - ndv, 2.0)) + palA() * 0.35 * pow(1.0 - ndv, 3.0);
}

float localInfo(vec3 p, float mat, out float leaf, out float vn, out float un) {
  Params P = getParams();
  vec3 w = warpP(p, P);
  float l, v, u;
  leaf = 0.0; vn = 0.0; un = 0.0;
  if (mat < 1.5) { sdOuter(w, P, l, v, u); leaf = l; vn = v; un = u; }
  else if (mat < 2.5) { sdMid(w, P, l, v, u); leaf = l; vn = v; un = u; }
  else if (mat < 3.5) { sdInner(w, P, l, v, u); leaf = l; vn = v; un = u; }
  else if (mat < 4.5) { sdStamen(w, P, l, v, u); leaf = l; vn = v; un = u; }
  else if (mat > 8.5 && mat < 9.5) { sdCrown(w, P, l, v, u); leaf = l; vn = v; un = u; }
  return 0.0;
}

vec3 shadeSurface(vec3 p, vec3 N, vec3 rd, float mat, float ao, float shadow) {
  if (mat == 10.0) {
    // golden pollen motes around the seed
    vec3 V = -rd;
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    return mix(palC(), vec3(1.0, 0.94, 0.80), 0.55) * (2.4 + 1.8 * ndv) + palA() * 0.4 * pow(1.0 - ndv, 2.0);
  }
  float leaf, vn, un;
  localInfo(p, mat, leaf, vn, un);
  float phase = 0.13 * uSeed + 0.11 * mat;

  if (uStyle == 1) {
    // GILDED: everything is precious metal; inner petals lighter champagne gold
    vec3 f0 = mat < 1.5 ? vec3(0.98, 0.72, 0.34) : (mat < 4.5 ? vec3(1.0, 0.84, 0.58) : vec3(0.96, 0.68, 0.30));
    float rough = mat < 1.5 ? 0.22 : 0.16;
    if (mat == 5.0) return shadeCore(p, N, rd, ao);
    if (mat == 7.0) return shadeOrb(p, N, rd, ao, 0.0);
    if (mat == 6.0 || mat == 8.0) return shadeOrb(p, N, rd, ao, 1.0);
    return shadeMetal(p, N, rd, ao, shadow, f0, rough, phase);
  }
  if (uStyle == 2) {
    // OBSIDIAN: smoky black glass with gold veins and cold fire rims
    if (mat == 5.0) return shadeCore(p, N, rd, ao);
    if (mat == 7.0) return shadeOrb(p, N, rd, ao, 0.0);
    if (mat == 6.0 || mat == 8.0) return shadeOrb(p, N, rd, ao, 1.0);
    vec3 V = -rd;
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fres = 0.08 + 0.92 * pow(1.0 - ndv, 5.0);
    vec3 R = reflect(rd, N);
    vec3 refl = envColor(R) * (0.55 + 0.45 * ao);
    vec3 col = vec3(0.008, 0.012, 0.016) + refl * (fres * 1.35 + 0.10);
    col += coolColor() * pow(1.0 - ndv, 2.2) * 0.55 * ao;
    col += keyColor() * pow(max(dot(N, normalize(LKEY + V)), 0.0), 140.0) * 1.3;
    if (mat < 4.5) {
      float rimMask = smoothstep(0.84, 0.965, leaf);
      float spine = (1.0 - smoothstep(0.012, 0.055, abs(vn))) * smoothstep(0.15, 0.5, leaf) * (1.0 - smoothstep(0.83, 0.95, leaf));
      float gm = clamp(rimMask + spine * 0.9, 0.0, 1.0);
      if (gm > 0.001) {
        vec3 gold = shadeMetal(p, N, rd, ao, shadow, vec3(1.0, 0.72, 0.30), 0.20, phase);
        col = mix(col, gold, smoothstep(0.1, 0.8, gm));
      }
    }
    return col;
  }
  // GLASS (default)
  if (mat == 5.0) return shadeCore(p, N, rd, ao);
  if (mat == 7.0) return shadeOrb(p, N, rd, ao, 0.0);
  if (mat == 6.0 || mat == 8.0) return shadeOrb(p, N, rd, ao, 1.0);
  if (mat < 1.5 || (mat > 3.5 && mat < 4.5)) {
    // outer sepals + stamens: warm aged gold
    bool outer = mat < 1.5;
    vec3 f0 = outer ? vec3(0.80, 0.46, 0.15) : vec3(1.0, 0.80, 0.38);
    float rough = outer ? 0.23 : 0.17;
    vec3 gold = shadeMetal(p, N, rd, ao, shadow, f0, rough, phase);
    float ndv = clamp(dot(N, -rd), 0.0, 1.0);
    if (outer) {
      vec3 film = 0.5 + 0.5 * cos(TAU * (ndv * 2.0 + phase + 0.4) + vec3(0.0, 2.1, 4.2));
      vec3 irid = mix(palA(), palB(), film.r) * (0.55 + 0.7 * film.g);
      gold += irid * f0 * (0.035 + 0.62 * pow(1.0 - ndv, 3.0)) * ao;
      gold += vec3(1.0, 0.66, 0.28) * 0.065 * (0.35 + 0.65 * ndv);
      // engraved filigree along the sepal: dark grooves + polished rim & spine
      float rim = smoothstep(0.86, 0.98, leaf);
      float spine = 1.0 - smoothstep(0.008, 0.040, abs(vn));
      float side = 1.0 - smoothstep(0.008, 0.034, abs(abs(vn) - 0.40));
      float grooves = clamp(spine + side * 0.7 + rim * 1.2, 0.0, 1.0);
      gold *= 0.88 + 0.12 * (1.0 - grooves);
      gold += vec3(1.0, 0.84, 0.54) * (rim * 0.45 + spine * 0.20 + side * 0.13) * (0.35 + 0.65 * ndv) * (0.5 + 0.5 * ao);
    }
    // patina at the base
    float patina = smoothstep(0.05, -0.72, p.y) * 0.30;
    gold = mix(gold, gold * vec3(0.58, 0.68, 0.60), patina);
    return gold;
  }
  // dark iridescent glass petals
  vec3 tint = mat < 2.5 ? vec3(0.0, 0.58, 0.80) : (mat < 3.5 ? vec3(0.42, 0.10, 0.95) : vec3(0.88, 0.06, 0.38));
  vec3 col = shadeDarkGlass(p, N, rd, ao, shadow, tint, leaf, vn, un, phase);
  return col;
}

// ----------------------------------------------------------------------------
// clay + contour + normal diagnostics
// ----------------------------------------------------------------------------
vec3 shadeClay(vec3 p, vec3 N, vec3 rd, float ao, float shadow) {
  vec3 V = -rd;
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float diff = max(dot(N, LKEY), 0.0);
  float rim = max(dot(N, LCOOL), 0.0);
  vec3 base = vec3(0.54, 0.47, 0.39);
  vec3 col = base * (0.16 + 0.95 * diff * shadow) * (0.35 + 0.65 * ao);
  col += base * 0.25 * (0.4 + 0.6 * max(N.y, 0.0)) * ao;
  col += palA() * 0.10 * rim * ao;
  col += vec3(0.9, 0.82, 0.7) * pow(1.0 - ndv, 3.0) * 0.08;
  return col;
}

vec3 shadeContour(vec3 p, vec3 N, vec3 rd, float mat) {
  vec3 V = -rd;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.6);
  float ang = atan(p.z, p.x);
  float r = length(p.xz);
  float c1 = abs(fract(p.y * 6.5 + r * 2.2 + ang * 0.5) - 0.5) * 2.0;
  float c2 = abs(fract(ang * 8.0 / TAU + p.y * 1.6 + r * 1.2) - 0.5) * 2.0;
  float lines = smoothstep(0.84, 0.985, c1) * 0.95 + smoothstep(0.91, 0.995, c2) * 0.5;
  vec3 col = vec3(0.008, 0.014, 0.018) + palB() * 0.05;
  col += palA() * (lines * 1.25 + fres * 1.2) + palC() * lines * 0.18;
  if (mat == 5.0) col += palC() * 1.2;
  return col;
}

// ----------------------------------------------------------------------------
// floor (obsidian dais with real reflections)
// ----------------------------------------------------------------------------
vec3 shadeFloor(vec3 p, vec3 rd, vec3 ro) {
  float r = length(p.xz);
  vec2 dir = p.xz / max(r, 1e-4);
  float t = uTime;
  float ph1 = r * 4.6 - t * 0.75;
  float ph2 = r * 10.5 + t * 0.50 + 1.7;
  float env1 = exp(-r * 0.22);
  float dh = 0.34 * cos(ph1) * 4.6 * env1 + 0.12 * cos(ph2) * 10.5;
  vec3 N = normalize(vec3(-dir.x * dh * 0.010, 1.0, -dir.y * dh * 0.010));
  float ndv = clamp(dot(N, -rd), 0.0, 1.0);
  float fres = 0.10 + 0.90 * pow(1.0 - ndv, 4.0);

  vec3 R = reflect(rd, N);
  vec3 refl;
  vec2 hit = traceScene(p + vec3(0.0, 0.02, 0.0), R, 9.0, 76);
  if (hit.x > 0.0) {
    vec3 hp = p + vec3(0.0, 0.02, 0.0) + R * hit.x;
    vec3 hn = calcNormal(hp);
    refl = shadeSurface(hp, hn, R, hit.y, 1.0, 1.0);
    refl = min(refl, vec3(10.0));
  } else {
    refl = envColor(R);
  }
  float sh = softShadow(p + vec3(0.0, 0.02, 0.0), LKEY, 0.04, 5.0, 8.0, 20);
  float nearD = map(vec3(p.x * 0.9, FLOOR_Y + 0.07, p.z * 0.9)).x;
  float contact = smoothstep(-0.10, 0.70, nearD);

  // separate the mirror image from the ambient sky reflection so the sculpture reads
  vec3 mirror = hit.x > 0.0 ? refl * 1.35 : envColor(R) * 0.30;
  vec3 base = vec3(0.004, 0.007, 0.010) * (0.45 + 0.55 * contact);
  vec3 col = base * (0.35 + 0.65 * sh) + mirror * (0.62 + fres * 1.35) * (0.84 + 0.16 * contact);
  // warm core light pooling
  float glow = exp(-length(p - vec3(0.0, CORE_Y, 0.0)) * 0.72);
  col += palC() * glow * glow * 0.09 * contact;
  return col;
}

// ----------------------------------------------------------------------------
// background
// ----------------------------------------------------------------------------
vec3 background(vec2 uv, vec3 rd, vec2 coreScreen, float aspect) {
  vec2 c = (uv - coreScreen) * vec2(aspect, 1.0);
  float d = length(c);
  // deep teal-to-ink backdrop with a faint violet aurora
  vec3 col = mix(vec3(0.018, 0.034, 0.045), vec3(0.002, 0.003, 0.006), smoothstep(0.05, 2.35, d));
  col += vec3(0.09, 0.045, 0.15) * exp(-d * 1.5) * 0.55;
  col += vec3(0.03, 0.10, 0.13) * exp(-abs(c.y + 0.70) * 2.4) * 0.65;
  // halo around the seed of light
  col += palC() * exp(-d * 2.7) * 0.34;
  col += palB() * exp(-d * 4.2) * 0.16;
  col += palA() * exp(-d * 6.6) * 0.12;
  // faint mist rising from the mirror
  col += vec3(0.07, 0.11, 0.13) * exp(-abs(c.y + 0.95) * 3.0) * exp(-abs(c.x) * 0.5) * 0.55;
  // delicate lunar halo behind the bloom
  float halo = exp(-pow((d - 1.38) / 0.055, 2.0)) * 0.16;
  col += mix(palC(), palA(), 0.55) * halo;
  // faint aurora-like bands, low and slow
  float band = sin(c.x * 1.4 + c.y * 2.6 + uSeed * 0.9) * 0.5 + 0.5;
  col += mix(palA(), palB(), band) * exp(-d * 1.5) * 0.035 * band;
  // sparse drifting motes
  vec2 gp = uv * vec2(aspect, 1.0) * 64.0;
  vec2 gi = floor(gp);
  vec2 gf = fract(gp) - 0.5;
  float h = hash21(gi + 13.7);
  float star = smoothstep(0.07, 0.0, length(gf)) * step(0.955, h) * (0.55 + 0.45 * sin(uTime * 0.9 + h * 40.0));
  col += vec3(0.80, 0.88, 1.0) * star * 0.32;
  // a few soft bokeh orbs
  vec2 bgp = uv * vec2(aspect, 1.0) * 9.0;
  vec2 bgi = floor(bgp);
  vec2 bgf = fract(bgp) - 0.5;
  float bh = hash21(bgi + 3.1);
  float bokeh = smoothstep(0.26, 0.0, length(bgf + (hash22(bgi) - 0.5) * 0.3)) * step(0.72, bh);
  col += mix(palA(), palB(), bh) * bokeh * 0.045;
  return col;
}

// ----------------------------------------------------------------------------
// camera / scene render
// ----------------------------------------------------------------------------
struct Cam {
  vec3 ro, fw, rt, up;
  float focal;
};

Cam makeCam(float yaw, float pitch, float aspect) {
  Cam c;
  float fit = min(1.0, aspect * 1.25);
  float radius = 5.15 / max(fit, 0.58);
  vec3 target = vec3(0.0, -0.10, 0.0);
  c.ro = target + vec3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)) * radius;
  c.fw = normalize(target - c.ro);
  c.rt = normalize(cross(c.fw, vec3(0.0, 1.0, 0.0)));
  c.up = cross(c.rt, c.fw);
  c.focal = 3.55; // ~31.4 deg vertical fov
  return c;
}

vec3 renderScene(vec2 frag, float aspect, Cam cam, out vec3 outNormal) {
  vec2 uv = (2.0 * frag - uRes) / uRes.y;
  vec2 p2 = uv;
  p2.x -= uShift;
  vec3 rd = normalize(cam.fw * cam.focal + cam.rt * p2.x + cam.up * p2.y);
  vec3 ro = cam.ro;

  // core projection for halo
  vec3 crel = vec3(0.0, CORE_Y, 0.0) - ro;
  float cz = max(dot(crel, cam.fw), 0.05);
  vec2 coreScreen = vec2(dot(crel, cam.rt), dot(crel, cam.up)) * cam.focal / cz;
  coreScreen.x += uShift;

  // floor
  float tFloor = 1e9;
  if (rd.y < -1e-4) tFloor = (FLOOR_Y - ro.y) / rd.y;
  float tObjMax = tFloor > 0.0 ? min(tFloor, 20.0) : 20.0;
  vec2 hit = traceScene(ro, rd, tObjMax, uSteps);

  vec3 col;
  if (hit.x > 0.0) {
    vec3 p = ro + rd * hit.x;
    vec3 N = calcNormal(p);
    outNormal = N;
    float ao = calcAO(p, N);
    float sh = softShadow(p + N * 0.015, LKEY, 0.03, 4.0, 12.0, 26);
    if (uDiag == 1) {
      col = shadeClay(p, N, rd, ao, sh);
    } else if (uDiag == 2) {
      return N * 0.5 + 0.5;
    } else if (uStyle == 3) {
      col = shadeContour(p, N, rd, hit.y);
    } else {
      col = shadeSurface(p, N, rd, hit.y, ao, sh);
    }
    // soft glow wrap
    float glow = exp(-length(p - vec3(0.0, CORE_Y, 0.0)) * 1.1);
    col += palC() * glow * glow * 0.12;
  } else if (tFloor > 0.0 && tFloor < 40.0) {
    vec3 p = ro + rd * tFloor;
    float rr = length(p.xz);
    if (rr < FLOOR_R + 0.1) {
      outNormal = vec3(0.0, 1.0, 0.0);
      if (uDiag == 2) return vec3(0.5, 1.0, 0.5);
      if (uStyle == 3) {
        float rings = smoothstep(0.75, 0.98, abs(fract(rr * 3.2) - 0.5) * 2.0);
        col = vec3(0.006, 0.010, 0.014) + palA() * (rings * 0.22 + exp(-rr * 0.8) * 0.10);
        col += palC() * exp(-rr * 2.0) * 0.08;
      } else if (uDiag == 1) {
        float sh = softShadow(p + vec3(0.0, 0.02, 0.0), LKEY, 0.04, 5.0, 8.0, 20);
        float c = 0.35 + 0.65 * smoothstep(-0.05, 0.95, map(vec3(p.x * 0.85, FLOOR_Y + 0.12, p.z * 0.85)).x);
        col = vec3(0.085, 0.078, 0.070) * (0.35 + 0.65 * sh) * c;
        col += palA() * 0.015 * exp(-rr * 1.2);
      } else {
        col = shadeFloor(p, rd, ro);
        vec3 bgc = background(uv, rd, coreScreen, aspect);
        float fog = 1.0 - exp(-rr * 0.050);
        col = mix(col, bgc, fog);
        // reflection dissolves into the dark mirror before the bottom edge
        float bot = smoothstep(-0.995, -0.56, uv.y);
        col = mix(bgc, col, bot);
      }
    } else {
      outNormal = -rd;
      col = background(uv, rd, coreScreen, aspect);
      if (uDiag == 2) return vec3(0.03, 0.03, 0.04);
      if (uDiag == 1) col = vec3(0.020, 0.019, 0.018);
    }
  } else {
    outNormal = -rd;
    col = background(uv, rd, coreScreen, aspect);
    if (uDiag == 2) return vec3(0.03, 0.03, 0.04);
    if (uDiag == 1) col = vec3(0.020, 0.019, 0.018);
  }

  if (hit.x > 0.0 || (tFloor > 0.0 && length((ro + rd * tFloor).xz) < FLOOR_R + 0.1)) {
    // screen-space halo
    float d = length((uv - coreScreen) * vec2(aspect, 1.0));
    col += palC() * exp(-d * 3.4) * 0.10;
  }
  return col;
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  float aspect = uRes.x / uRes.y;
  float yaw = uYaw;
  float pitch = uPitch;
  Cam cam = makeCam(yaw, pitch, aspect);

  vec3 col;
  if (uSS >= 2) {
    vec3 acc = vec3(0.0);
    vec3 nrm;
    for (int j = 0; j < 2; j++) {
      for (int i = 0; i < 2; i++) {
        vec2 off = vec2(float(i), float(j)) * 0.5 - 0.25;
        acc += renderScene(fc + off, aspect, cam, nrm);
      }
    }
    col = acc * 0.25;
  } else {
    vec3 nrm;
    col = renderScene(fc, aspect, cam, nrm);
  }

  if (uDiag == 2) {
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  }

  // tone map + grade
  col = tonemap(col);
  col = pow(col, vec3(1.0 / 2.2));
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(luma), col, 1.18);
  // gentle teal lift in shadows, warm highlights
  col = mix(col, col * vec3(0.92, 1.00, 1.06), 1.0 - smoothstep(0.0, 0.45, dot(col, vec3(0.333))));
  col = mix(col, col * vec3(1.05, 1.01, 0.95), smoothstep(0.45, 1.0, dot(col, vec3(0.333))));
  // vignette
  vec2 q = fc / uRes;
  float vig = 1.0 - 0.36 * pow(length((q - 0.5) * vec2(1.05, 1.0)) * 1.55, 2.4);
  col *= clamp(vig, 0.0, 1.0);
  // film grain
  float g = hash21(fc + fract(uTime) * 71.0) - 0.5;
  col += g * 0.018;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// ----------------------------------------------------------------------------
// JS runtime
// ----------------------------------------------------------------------------
const STYLE_MAP = { glass: 0, gold: 1, gilded: 1, obsidian: 2, wire: 3, contour: 3 };
const PALETTE_MAP = { default: 0, pearl: 0, ember: 1, jade: 2 };
const DIAG_MAP = { none: 0, beauty: 0, clay: 1, normal: 2 };

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error('Shader compile error: ' + log);
  }
  return sh;
}

function makeFallback(seed) {
  return {
    supported: false,
    ready: Promise.resolve(false),
    setSeed() {}, randomize() {}, setMode() {}, setPalette() {}, setPaused() {},
    setAutoRotate() {}, setView() {}, setShift() {}, dispose() {}, state: { seed },
  };
}

export function mountCrystal(canvas, opts = {}) {
  if (!canvas) return makeFallback(opts.seed ?? 7);
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: !!opts.preserveDrawingBuffer,
  });
  if (!gl) {
    console.warn('[crystal] WebGL2 unavailable — using fallback');
    return makeFallback(opts.seed ?? 7);
  }

  let program;
  try {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error('Program link error: ' + gl.getProgramInfoLog(program));
    }
    gl.deleteShader(vs); gl.deleteShader(fs);
  } catch (err) {
    console.error('[crystal] shader error:', err.message);
    return makeFallback(opts.seed ?? 7);
  }

  const loc = {};
  for (const name of ['uRes', 'uTime', 'uSeed', 'uYaw', 'uPitch', 'uShift', 'uStyle', 'uDiag', 'uPalette', 'uSS', 'uSteps', 'uExposure']) {
    loc[name] = gl.getUniformLocation(program, name);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const capture = !!opts.capture;
  const state = {
    seed: Number.isFinite(opts.seed) ? opts.seed : 7,
    style: STYLE_MAP[opts.mode ?? opts.style ?? 'glass'] ?? 0,
    palette: PALETTE_MAP[opts.palette ?? 'default'] ?? 0,
    diag: DIAG_MAP[opts.diag ?? 'none'] ?? 0,
    yaw: opts.yaw ?? 0.62,
    yawTarget: opts.yaw ?? 0.62,
    pitch: opts.pitch ?? 0.23,
    pitchTarget: opts.pitch ?? 0.23,
    shiftX: opts.shiftX ?? 0.0,
    autoRotate: opts.autoRotate !== false && !reducedMotion && !capture,
    paused: !!opts.paused,
    time: opts.time ?? 0,
    interactive: opts.interactive !== false,
    quality: opts.quality ?? 'auto',
    exposure: opts.exposure ?? 1.02,
    ss: opts.supersample ?? (opts.quality === 'high' ? 2 : 1),
    steps: opts.steps ?? (opts.quality === 'high' ? 140 : opts.quality === 'low' ? 72 : 96),
    maxPixels: opts.maxPixels ?? (opts.quality === 'high' ? 2.2e6 : opts.quality === 'low' ? 4.5e5 : 9.5e5),
    perfScale: 1.0,
    hugeFrames: 0,
    slowNotified: false,
    visible: true,
    running: false,
    disposed: false,
    dragging: false,
    lastInteract: 0,
    pointerId: null,
  };

  let raf = 0;
  let lastT = 0;
  let frameAvg = 16;
  let slowFrames = 0;
  let readyResolve;
  const ready = new Promise((res) => { readyResolve = res; });

  function cssSize() {
    if (opts.fixedSize) return { w: opts.fixedSize[0], h: opts.fixedSize[1], dpr: 1 };
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || canvas.clientWidth || 960));
    const h = Math.max(1, Math.round(rect.height || canvas.clientHeight || 600));
    let dprCap = 2;
    if (state.quality === 'low') dprCap = 1;
    else if (state.quality === 'auto') dprCap = 1.5;
    let dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    if (opts.pixelRatio) dpr = opts.pixelRatio;
    return { w, h, dpr };
  }

  function resize() {
    const { w, h, dpr } = cssSize();
    let scale = state.perfScale;
    if (state.quality === 'auto' && !capture) {
      const pix = w * h * dpr * dpr * scale * scale;
      if (pix > state.maxPixels) scale *= Math.sqrt(state.maxPixels / pix);
    } else if (state.quality === 'low' && !capture) {
      const pix = w * h * dpr * dpr * scale * scale;
      if (pix > state.maxPixels) scale *= Math.sqrt(state.maxPixels / pix);
    }
    const bw = Math.max(2, Math.round(w * dpr * scale));
    const bh = Math.max(2, Math.round(h * dpr * scale));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function draw() {
    resize();
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.uniform2f(loc.uRes, canvas.width, canvas.height);
    gl.uniform1f(loc.uTime, state.time);
    gl.uniform1f(loc.uSeed, state.seed);
    gl.uniform1f(loc.uYaw, state.yaw);
    gl.uniform1f(loc.uPitch, state.pitch);
    gl.uniform1f(loc.uShift, state.shiftX);
    gl.uniform1i(loc.uStyle, state.style);
    gl.uniform1i(loc.uDiag, state.diag);
    gl.uniform1i(loc.uPalette, state.palette);
    gl.uniform1i(loc.uSS, state.ss);
    gl.uniform1i(loc.uSteps, state.steps);
    gl.uniform1f(loc.uExposure, state.exposure);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let firstFrame = true;
  function frame(now) {
    if (state.disposed) return;
    if (!state.running) return;
    if (gl.isContextLost && gl.isContextLost()) { stop(); return; }
    if (!lastT) lastT = now;
    const dtRaw = (now - lastT) / 1000;
    const dt = Math.min(0.05, Math.max(0.0001, dtRaw));
    lastT = now;

    // auto orbit + damping
    const dragging = state.dragging;
    if (state.autoRotate && !dragging && !state.paused) {
      state.yawTarget += dt * 0.12;
    }
    const k = 1.0 - Math.exp(-dt * 9.0);
    state.yaw += (state.yawTarget - state.yaw) * k;
    state.pitch += (state.pitchTarget - state.pitch) * k;
    if (!state.paused && !reducedMotion && !capture) state.time += dt;

    draw();
    if (firstFrame) {
      firstFrame = false;
      readyResolve(true);
    }

    // Frame-time safety:
    //  - auto/low quality reduce internal resolution quickly when frames are slow;
    //  - if the device simply cannot ray-march the sculpture in real time, bail out
    //    to the designed still plate instead of freezing the tab.
    const watch = !capture && opts.watchdog !== false && state.quality !== 'high';
    if (watch) {
      const ms = dtRaw * 1000;
      frameAvg = frameAvg * 0.9 + ms * 0.1;
      if (ms > 350) state.hugeFrames += 1;
      if (state.quality === 'auto' && frameAvg > 55 && state.perfScale > 0.5) {
        slowFrames++;
        if (slowFrames > 4) {
          state.perfScale = Math.max(0.5, state.perfScale * 0.86);
          slowFrames = 0;
          frameAvg = 28;
        }
      } else {
        slowFrames = Math.max(0, slowFrames - 1);
      }
      if (!state.slowNotified && (state.hugeFrames >= 2 || (frameAvg > 280 && slowFrames > 2))) {
        state.slowNotified = true;
        stop();
        if (typeof opts.onSlow === 'function') {
          try { opts.onSlow({ frameAvg, ms }); } catch (_) { /* noop */ }
        }
        return;
      }
    }
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (state.running || state.disposed) return;
    if (capture) { draw(); if (firstFrame) { firstFrame = false; readyResolve(true); } return; }
    if (reducedMotion || state.paused) { draw(); if (firstFrame) { firstFrame = false; readyResolve(true); } return; }
    state.running = true;
    lastT = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    state.running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  // pointer interaction: drag to orbit, never hijack page scroll
  function onPointerDown(e) {
    if (!state.interactive || capture) return;
    if (e.button !== undefined && e.button !== 0) return;
    state.dragging = true;
    state.pointerId = e.pointerId;
    state.lastInteract = performance.now();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    canvas.style.cursor = 'grabbing';
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (!state.dragging || e.pointerId !== state.pointerId) return;
    const dx = e.movementX ?? 0;
    const dy = e.movementY ?? 0;
    state.yawTarget += dx * 0.0065;
    state.pitchTarget = Math.max(-0.16, Math.min(0.72, state.pitchTarget + dy * 0.0045));
    state.lastInteract = performance.now();
  }
  function onPointerUp(e) {
    if (e.pointerId !== state.pointerId) return;
    state.dragging = false;
    state.pointerId = null;
    canvas.style.cursor = 'grab';
    try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
  }
  if (state.interactive) {
    canvas.style.touchAction = 'pan-y';
    canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
  }

  // resize + visibility
  const ro = ('ResizeObserver' in window) ? new ResizeObserver(() => {
    if (state.disposed) return;
    if (!state.running) { draw(); }
  }) : null;
  if (ro) ro.observe(canvas);
  const onWinResize = () => { if (!state.disposed && !state.running) draw(); };
  window.addEventListener('resize', onWinResize);

  const io = ('IntersectionObserver' in window) ? new IntersectionObserver((entries) => {
    for (const en of entries) {
      state.visible = en.isIntersecting;
      if (state.visible && !state.paused && !reducedMotion && !capture) start();
      else if (!state.visible) stop();
    }
  }, { rootMargin: '120px' }) : null;
  if (io) io.observe(canvas);

  const onVisibility = () => {
    if (document.hidden) stop();
    else if (state.visible && !state.paused && !reducedMotion && !capture) start();
  };
  document.addEventListener('visibilitychange', onVisibility);

  // A lost GPU context must never leave a frozen black canvas: hand control back
  // to the stage so it can reveal the still plate and stop requesting frames.
  const onContextLost = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    stop();
    if (typeof opts.onContextLost === 'function') {
      try { opts.onContextLost(e); } catch (_) { /* noop */ }
    }
  };
  const onContextRestored = () => {
    if (typeof opts.onContextRestored === 'function') {
      try { opts.onContextRestored(); } catch (_) { /* noop */ }
    }
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  // initial paint
  draw();
  start();
  if (capture) { draw(); if (firstFrame) { firstFrame = false; readyResolve(true); } }
  if (reducedMotion || state.paused) { readyResolve(true); firstFrame = false; }

  const api = {
    supported: true,
    ready,
    state,
    setSeed(n) {
      state.seed = Number.isFinite(+n) ? +n : 7;
      state.time = opts.time ?? 0;
      if (!state.running) draw();
    },
    randomize() {
      state.seed = Math.floor(Math.random() * 9973) + 1;
      state.time = opts.time ?? 0;
      if (!state.running) draw();
    },
    setMode(m) {
      state.style = STYLE_MAP[m] ?? 0;
      state.diag = 0;
      if (!state.running) draw();
    },
    setPalette(p) {
      state.palette = PALETTE_MAP[p] ?? 0;
      if (!state.running) draw();
    },
    setView(v) {
      state.diag = DIAG_MAP[v] ?? 0;
      if (!state.running) draw();
    },
    setPaused(paused) {
      state.paused = !!paused;
      if (state.paused) { stop(); draw(); }
      else if (state.visible && !reducedMotion && !capture) start();
    },
    setAutoRotate(v) {
      state.autoRotate = !!v;
    },
    setShift(x) {
      state.shiftX = +x || 0;
      if (!state.running) draw();
    },
    setExposure(x) {
      state.exposure = +x || 1.0;
      if (!state.running) draw();
    },
    setQuality(q) {
      state.quality = q;
      if (q === 'high') { state.ss = 2; state.steps = 140; state.maxPixels = 2.2e6; }
      else if (q === 'low') { state.ss = 1; state.steps = 72; state.maxPixels = 4.5e5; }
      else { state.ss = 1; state.steps = 96; state.maxPixels = 9.5e5; }
      if (!state.running) draw();
    },
    restart() {
      state.time = opts.time ?? 0;
      state.paused = false;
      start();
      if (!state.running) draw();
    },
    renderOnce(t = 0) {
      state.time = t;
      draw();
      return true;
    },
    dispose() {
      state.disposed = true;
      stop();
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onWinResize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      gl.deleteProgram(program);
      gl.deleteVertexArray(vao);
    },
  };
  return api;
}

export default mountCrystal;
