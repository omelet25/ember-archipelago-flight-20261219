// WebGL2 renderer: fBm archipelago terrain with patchwork fields and
// contour shading, wave-banded sea, layered cloud sky, runways with
// approach-light gantries, double target rings, storm columns, puff-cloud
// clusters and a detailed built-from-boxes aircraft. One mesh format
// (position, normal, colour+emissive) for everything; static world in one
// buffer, per-frame actors in a small dynamic buffer.

import { ISLANDS_7, AIRFIELDS_5, LANDMARKS, terrainHeightAt, fbmHeightNoise } from "./world-7-islands-5-airfields-3-storms.js";

const VERT = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec4 aCol;
uniform mat4 uMVP;
uniform vec3 uSun;
out vec3 vCol; out float vLight; out float vDepth; out float vEmissive; out vec3 vWorld;
out vec3 vNorm;
void main(){
  gl_Position = uMVP * vec4(aPos, 1.0);
  vWorld = aPos;
  vNorm = aNorm;
  vCol = aCol.rgb; vEmissive = aCol.a;
  vLight = 0.42 + 0.72 * max(0.0, dot(normalize(aNorm), normalize(uSun)));
  vDepth = gl_Position.w;
}`;
const FRAG = `#version 300 es
precision mediump float;
in vec3 vCol; in float vLight; in float vDepth; in float vEmissive; in vec3 vWorld;
in vec3 vNorm;
uniform vec3 uFog; uniform float uFogDensity; uniform float uAlpha;
out vec4 outColor;
float cellHash(vec2 cell){
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}
void main(){
  vec3 base = vCol;
  float upFacing = smoothstep(0.72, 0.94, normalize(vNorm).y);
  // Patchwork farmland: flat lowland green is re-parcelled into fields of
  // wheat, pasture, plough and meadow, each parcel a hashed rectangle.
  float lowland = upFacing * smoothstep(2.0, 9.0, vWorld.y)
                * (1.0 - smoothstep(150.0, 215.0, vWorld.y))
                * step(base.r, base.g);
  if (lowland > 0.01) {
    vec2 parcel = floor(vec2(vWorld.x / 74.0, vWorld.z / 56.0));
    float pick = cellHash(parcel);
    vec3 field = pick < 0.30 ? vec3(0.26, 0.54, 0.22)
               : pick < 0.52 ? vec3(0.80, 0.66, 0.26)
               : pick < 0.70 ? vec3(0.16, 0.42, 0.20)
               : pick < 0.86 ? vec3(0.52, 0.38, 0.24)
               :               vec3(0.40, 0.62, 0.26);
    // Hedgerow darkening on parcel borders.
    vec2 frac = abs(fract(vec2(vWorld.x / 74.0, vWorld.z / 56.0)) - 0.5);
    float hedge = smoothstep(0.42, 0.5, max(frac.x, frac.y));
    field *= 1.0 - hedge * 0.50;
    base = mix(base, field, lowland * 0.90);
  }
  // Contour bands on the hills so slopes read as surveyed terrain.
  float contour = smoothstep(0.42, 0.5, abs(fract(vWorld.y / 20.0) - 0.5));
  base *= 1.0 - contour * upFacing * smoothstep(45.0, 110.0, vWorld.y) * 0.38;
  // Sea: swell bands and sun-glitter cells instead of one flat blue.
  float sea = upFacing * (1.0 - smoothstep(0.4, 1.6, vWorld.y)) * step(base.r, base.b);
  if (sea > 0.01) {
    float swell = sin((vWorld.x * 0.55 + vWorld.z) * 0.055
                    + cellHash(floor(vWorld.xz / 240.0)) * 6.28);
    float glitter = step(0.80, cellHash(floor(vWorld.xz / 22.0)));
    base += sea * (vec3(0.05, 0.10, 0.12) * smoothstep(0.55, 0.95, swell)
                 + vec3(0.20, 0.17, 0.10) * glitter);
  }
  // Procedural ground texture: two scales of cells break up flat colour,
  // fading with distance so far terrain stays clean rather than noisy.
  float nearFade = exp(-vDepth * 0.00055);
  float tex = 0.74 + cellHash(floor(vWorld.xz / 15.0)) * 0.44
                   + cellHash(floor(vWorld.xz / 5.0)) * 0.18 * nearFade;
  vec3 lit = base * tex * vLight + vCol * vEmissive * 1.6;
  float f = 1.0 - exp(-vDepth * uFogDensity);
  outColor = vec4(mix(lit, uFog, clamp(f, 0.0, 1.0)), uAlpha);
}`;
const SKY_VERT = `#version 300 es
layout(location=0) in vec2 aP; out vec2 vP;
void main(){ vP = aP; gl_Position = vec4(aP, 0.999, 1.0); }`;
const SKY_FRAG = `#version 300 es
precision mediump float;
in vec2 vP; uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunCol;
uniform vec2 uSunScreen; uniform float uTime; out vec4 outColor;
float skyHash(vec2 cell){
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}
float skyNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
             mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float skyFbm(vec2 p){
  float sum = 0.0, amp = 0.55;
  for (int i = 0; i < 4; i++) {
    sum += amp * skyNoise(p);
    p = p * 2.13 + vec2(19.7, 7.3);
    amp *= 0.5;
  }
  return sum;
}
void main(){
  float t = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(t, 1.35));
  float d = distance(vP * vec2(1.6, 1.0), uSunScreen * vec2(1.6, 1.0));
  col += uSunCol * (exp(-d * 5.5) * 0.85 + exp(-d * 22.0) * 1.4);
  // Layered stratocumulus: two fbm decks, sun-tinted tops over grey bases,
  // so the sky carries weather instead of reading as a flat gradient.
  float deckBand = smoothstep(0.27, 0.45, t) * (1.0 - smoothstep(0.92, 1.0, t));
  float deck = skyFbm(vec2(vP.x * 4.2 + uTime * 0.004, vP.y * 8.5));
  float cloud = smoothstep(0.41, 0.67, deck) * deckBand;
  vec3 cloudCol = mix(uHorizon * 0.52 + vec3(0.07), vec3(1.04, 0.95, 0.86),
                      smoothstep(0.55, 0.95, deck));
  cloudCol += uSunCol * exp(-d * 3.2) * 0.45;
  col = mix(col, cloudCol, cloud * 0.88);
  float wisps = smoothstep(0.54, 0.82,
    skyFbm(vec2(vP.x * 5.5 - uTime * 0.006, vP.y * 11.0 + 4.0)))
    * smoothstep(0.48, 0.78, t);
  col = mix(col, vec3(1.0, 0.97, 0.94), wisps * 0.48);
  outColor = vec4(col, 1.0);
}`;

export const SKY_PALETTES = {
  sunset: { top: [0.16, 0.30, 0.55], horizon: [0.98, 0.62, 0.34], sun: [1.0, 0.62, 0.28], fog: [0.86, 0.58, 0.40], sunDir: [-0.62, 0.34, -0.55], fogDensity: 0.000055 },
  day:    { top: [0.20, 0.45, 0.78], horizon: [0.75, 0.86, 0.95], sun: [1.0, 0.95, 0.80], fog: [0.72, 0.83, 0.92], sunDir: [0.45, 0.80, -0.35], fogDensity: 0.000045 },
  dusk:   { top: [0.10, 0.16, 0.38], horizon: [0.85, 0.42, 0.30], sun: [1.0, 0.45, 0.22], fog: [0.55, 0.38, 0.38], sunDir: [-0.70, 0.16, -0.40], fogDensity: 0.00007 },
  night:  { top: [0.015, 0.03, 0.09], horizon: [0.10, 0.16, 0.30], sun: [0.55, 0.65, 0.90], fog: [0.06, 0.09, 0.17], sunDir: [0.40, 0.55, -0.60], fogDensity: 0.00009 },
  storm:  { top: [0.16, 0.22, 0.34], horizon: [0.52, 0.58, 0.66], sun: [0.70, 0.72, 0.75], fog: [0.44, 0.50, 0.58], sunDir: [0.20, 0.45, -0.50], fogDensity: 0.00011 },
};

// ---- tiny matrix helpers (column-major) ----
export function matPerspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2), m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f; m[10] = (far + near) / (near - far);
  m[11] = -1; m[14] = 2 * far * near / (near - far);
  return m;
}
export function matLookAt(eye, centre, up) {
  let zx = eye[0] - centre[0], zy = eye[1] - centre[1], zz = eye[2] - centre[2];
  let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const m = new Float32Array(16);
  m[0] = xx; m[1] = yx; m[2] = zx; m[4] = xy; m[5] = yy; m[6] = zy;
  m[8] = xz; m[9] = yz; m[10] = zz;
  m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  m[15] = 1;
  return m;
}
export function matMultiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}

// ---- mesh builder ----
export class MeshBuilder {
  constructor() { this.data = []; }
  tri(a, b, c, col, emissive = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) this.data.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], emissive);
  }
  quad(a, b, c, d, col, emissive = 0) { this.tri(a, b, c, col, emissive); this.tri(a, c, d, col, emissive); }
  // Axis-aligned or basis-oriented box. basis: [right, up, back] unit vectors.
  box(centre, size, col, emissive = 0, basis = null) {
    const r = basis ? basis[0] : [1, 0, 0], u = basis ? basis[1] : [0, 1, 0], k = basis ? basis[2] : [0, 0, 1];
    const hx = size[0] / 2, hy = size[1] / 2, hz = size[2] / 2;
    const corner = (sx, sy, sz) => [
      centre[0] + r[0] * hx * sx + u[0] * hy * sy + k[0] * hz * sz,
      centre[1] + r[1] * hx * sx + u[1] * hy * sy + k[1] * hz * sz,
      centre[2] + r[2] * hx * sx + u[2] * hy * sy + k[2] * hz * sz];
    const c = [];
    for (const sz of [-1, 1]) for (const sy of [-1, 1]) for (const sx of [-1, 1]) c.push(corner(sx, sy, sz));
    // c index: sz major, then sy, then sx
    const shade = (f) => [col[0] * f, col[1] * f, col[2] * f];
    this.quad(c[4], c[5], c[7], c[6], shade(1.0), emissive);   // back (+z local)
    this.quad(c[1], c[0], c[2], c[3], shade(0.92), emissive);  // front
    this.quad(c[2], c[3], c[7], c[6], shade(1.08), emissive);  // top
    this.quad(c[0], c[1], c[5], c[4], shade(0.62), emissive);  // bottom
    this.quad(c[1], c[3], c[7], c[5], shade(0.85), emissive);  // right
    this.quad(c[4], c[6], c[2], c[0], shade(0.78), emissive);  // left
  }
  cone(centre, radius, height, col, segments = 7, emissive = 0) {
    const apex = [centre[0], centre[1] + height, centre[2]];
    for (let i = 0; i < segments; i++) {
      const a1 = i / segments * Math.PI * 2, a2 = (i + 1) / segments * Math.PI * 2;
      this.tri([centre[0] + Math.cos(a1) * radius, centre[1], centre[2] + Math.sin(a1) * radius],
               [centre[0] + Math.cos(a2) * radius, centre[1], centre[2] + Math.sin(a2) * radius],
               apex, col, emissive);
    }
  }
  cylinder(centre, radius, height, col, segments = 14, emissive = 0) {
    for (let i = 0; i < segments; i++) {
      const a1 = i / segments * Math.PI * 2, a2 = (i + 1) / segments * Math.PI * 2;
      const p = (a, y) => [centre[0] + Math.cos(a) * radius, y, centre[2] + Math.sin(a) * radius];
      this.quad(p(a1, centre[1]), p(a2, centre[1]), p(a2, centre[1] + height), p(a1, centre[1] + height), col, emissive);
    }
  }
  // Flattened ellipsoid puff: cloud lobes, wheel pants, boat hulls.
  ellipsoid(centre, radii, col, emissive = 0, segments = 9, rings = 5) {
    const point = (a, b) => [
      centre[0] + Math.cos(a) * Math.cos(b) * radii[0],
      centre[1] + Math.sin(b) * radii[1],
      centre[2] + Math.sin(a) * Math.cos(b) * radii[2]];
    for (let r = 0; r < rings; r++) {
      const b1 = -Math.PI / 2 + r / rings * Math.PI;
      const b2 = -Math.PI / 2 + (r + 1) / rings * Math.PI;
      const shade = 0.82 + (r / rings) * 0.30;
      const c = [col[0] * shade, col[1] * shade, col[2] * shade];
      for (let i = 0; i < segments; i++) {
        const a1 = i / segments * Math.PI * 2, a2 = (i + 1) / segments * Math.PI * 2;
        this.quad(point(a1, b1), point(a2, b1), point(a2, b2), point(a1, b2), c, emissive);
      }
    }
  }
}

function seededRandom(seed) {
  let s = seed | 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967295; };
}

function biomeColour(h, slope, x, z) {
  const n = fbmHeightNoise(x * 3.1, z * 3.1);
  if (h < 1.2) return [0.76, 0.68, 0.46];                                   // sand
  if (h < 60) return [0.24 + n * 0.10, 0.52 + n * 0.12, 0.22];              // meadow
  if (h < 170) return [0.16 + n * 0.08, 0.42 + n * 0.10, 0.20];             // pine green
  if (h < 300 || slope > 0.85) return [0.45 + n * 0.10, 0.40 + n * 0.08, 0.36]; // rock
  return [0.92, 0.93, 0.96];                                                // snow cap
}

export function buildStaticWorldMesh() {
  const mesh = new MeshBuilder();
  const N = 124, extent = 6600, step = extent * 2 / N;
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    heights[j * (N + 1) + i] = terrainHeightAt(-extent + i * step, -extent + j * step);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x0 = -extent + i * step, z0 = -extent + j * step;
    const h00 = heights[j * (N + 1) + i], h10 = heights[j * (N + 1) + i + 1];
    const h01 = heights[(j + 1) * (N + 1) + i], h11 = heights[(j + 1) * (N + 1) + i + 1];
    const hMid = (h00 + h10 + h01 + h11) / 4;
    if (hMid < -14) continue; // deep seabed hidden by sea plane
    const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
    const col = biomeColour(hMid, slope, x0, z0);
    mesh.quad([x0, h00, z0], [x0 + step, h10, z0], [x0 + step, h11, z0 + step], [x0, h01, z0 + step], col);
  }
  // Sea: layered quads for a two-tone swell look.
  mesh.quad([-extent, 0, -extent], [extent, 0, -extent], [extent, 0, extent], [-extent, 0, extent], [0.07, 0.32, 0.48]);
  const rand = seededRandom(20261219);
  for (let i = 0; i < 520; i++) {
    const x = (rand() - 0.5) * 11800, z = (rand() - 0.5) * 11800;
    if (terrainHeightAt(x, z) > -4) continue;
    const w = 90 + rand() * 260;
    mesh.quad([x - w, 0.35, z - 7], [x + w, 0.35, z - 7], [x + w, 0.35, z + 7], [x - w, 0.35, z + 7],
      [0.16, 0.45, 0.58], 0.12);
  }
  // Fishing boats and mail launches riding the swell near every coast:
  // hull, cabin, mast and a white sail triangle that catches the light.
  for (let i = 0; i < 64; i++) {
    const isle = ISLANDS_7[(rand() * 7) | 0];
    const a = rand() * Math.PI * 2, d = isle.radius * (1.02 + rand() * 0.45);
    const x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
    if (terrainHeightAt(x, z) > -3) continue;
    const heading = rand() * Math.PI * 2;
    const fwd = [Math.sin(heading), 0, -Math.cos(heading)];
    const right = [Math.cos(heading), 0, Math.sin(heading)];
    const hullCol = [[0.72, 0.24, 0.16], [0.16, 0.38, 0.55], [0.90, 0.85, 0.74], [0.20, 0.50, 0.38]][(rand() * 4) | 0];
    mesh.box([x, 1.6, z], [5.5, 3.2, 17], hullCol, 0, [right, [0, 1, 0], [-fwd[0], 0, -fwd[2]]]);
    mesh.box([x - fwd[0] * 3, 4.6, z - fwd[2] * 3], [4.2, 3.0, 5.5], [0.94, 0.92, 0.86], 0,
      [right, [0, 1, 0], [-fwd[0], 0, -fwd[2]]]);
    mesh.box([x + fwd[0] * 2.5, 9.5, z + fwd[2] * 2.5], [0.45, 15, 0.45], [0.35, 0.26, 0.18]);
    const mastTop = [x + fwd[0] * 2.5, 16.5, z + fwd[2] * 2.5];
    mesh.tri(mastTop, [x + fwd[0] * 2.5, 4.5, z + fwd[2] * 2.5],
      [x - fwd[0] * 6.5, 4.8, z - fwd[2] * 6.5], [0.96, 0.94, 0.88], 0.18);
    mesh.box([x, 0.5, z], [9, 0.5, 24], [0.30, 0.58, 0.66], 0.25,
      [right, [0, 1, 0], [-fwd[0], 0, -fwd[2]]]); // wake foam
  }
  // Trees, rocks, houses scattered by seeded random on dry land.
  for (let i = 0; i < 4300; i++) {
    const isle = ISLANDS_7[(rand() * 7) | 0];
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * isle.radius * 0.92;
    const x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
    const h = terrainHeightAt(x, z);
    if (h < 4 || h > 300) continue;
    let nearField = false;
    for (const f of AIRFIELDS_5) if (Math.hypot(x - f.x, z - f.z) < f.length * 0.62) nearField = true;
    if (nearField) continue;
    if (rand() < 0.84) {
      const s = 14 + rand() * 17;
      const pine = [0.08 + rand() * 0.09, 0.32 + rand() * 0.16, 0.15];
      mesh.box([x, h + s * 0.22, z], [1.3, s * 0.45, 1.3], [0.32, 0.22, 0.14]);
      mesh.cone([x, h + s * 0.34, z], s * 0.40, s * 0.78, pine, 7);
      mesh.cone([x, h + s * 0.78, z], s * 0.26, s * 0.66,
        [pine[0] * 1.25, pine[1] * 1.18, pine[2] * 1.2], 7);
    } else {
      const s = 3 + rand() * 7;
      mesh.box([x, h + s * 0.3, z], [s, s * 0.7, s * 0.8], [0.48, 0.45, 0.42]);
    }
  }
  // Farm patches and field boundaries on the low land.
  const farmColours = [[0.72, 0.62, 0.28], [0.45, 0.62, 0.26], [0.62, 0.48, 0.30], [0.35, 0.55, 0.30]];
  for (let i = 0; i < 720; i++) {
    const isle = ISLANDS_7[(rand() * 7) | 0];
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * isle.radius * 0.8;
    const x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
    const h = terrainHeightAt(x, z);
    if (h < 3 || h > 90) continue;
    let nearField = false;
    for (const f of AIRFIELDS_5) if (Math.hypot(x - f.x, z - f.z) < f.length * 0.6) nearField = true;
    if (nearField) continue;
    const w = 70 + rand() * 130, dep = 50 + rand() * 100, y = h + 1.2;
    // Dark hedgerow parcel under the crop colour, plus crop-row stripes.
    mesh.quad([x - w / 2 - 4, y - 0.25, z - dep / 2 - 4], [x + w / 2 + 4, y - 0.25, z - dep / 2 - 4],
              [x + w / 2 + 4, y - 0.25, z + dep / 2 + 4], [x - w / 2 - 4, y - 0.25, z + dep / 2 + 4],
              [0.16, 0.34, 0.16]);
    mesh.quad([x - w / 2, y, z - dep / 2], [x + w / 2, y, z - dep / 2],
              [x + w / 2, y, z + dep / 2], [x - w / 2, y, z + dep / 2],
              farmColours[(rand() * farmColours.length) | 0]);
    for (let row = -2; row <= 2; row++) {
      if (row === 0) continue;
      mesh.quad([x - w / 2, y + 0.22, z + row * dep / 6 - 2.2],
                [x + w / 2, y + 0.22, z + row * dep / 6 - 2.2],
                [x + w / 2, y + 0.22, z + row * dep / 6 + 2.2],
                [x - w / 2, y + 0.22, z + row * dep / 6 + 2.2],
                [0.30, 0.42, 0.20]);
    }
  }
  // Ridge wind turbines: white poles with three-blade rotors facing the
  // prevailing westerly, turning the skyline into a landmark from the air.
  for (let i = 0; i < 14; i++) {
    const isle = ISLANDS_7[(rand() * 7) | 0];
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * isle.radius * 0.55;
    const x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
    const h = terrainHeightAt(x, z);
    if (h < 70 || h > 330) continue;
    mesh.cylinder([x, h, z], 1.8, 46, [0.92, 0.93, 0.94], 8);
    mesh.box([x - 3, h + 46, z], [9, 4.2, 4.2], [0.88, 0.89, 0.90]);
    const rotorA = rand() * Math.PI * 2;
    for (let blade = 0; blade < 3; blade++) {
      const ba = rotorA + blade * Math.PI * 2 / 3;
      const dir = [0, Math.cos(ba), Math.sin(ba)];
      const side = [0, -Math.sin(ba), Math.cos(ba)];
      mesh.box([x - 8, h + 46 + dir[1] * 13, z + dir[2] * 13], [0.7, 26, 2.6],
        [0.95, 0.96, 0.97], 0.12, [[1, 0, 0], dir, side]);
    }
    mesh.box([x - 8, h + 46, z], [2.6, 2.6, 2.6], [0.85, 0.30, 0.20], 0.7);
  }
  // Coast roads stitching towns to airfields, with centre dashes.
  const roadRoutes = [
    [[-150, 620], [180, 470], [420, 240], [760, -160], [1050, -780]],
    [[-3300, -2250], [-3050, -2650], [-2750, -3100]],
    [[3350, -2550], [3650, -2900], [3950, -3200]],
    [[-3550, 2850], [-3850, 2450], [-4150, 2050]],
    [[900, 3350], [1080, 3720], [1250, 4050]],
  ];
  for (const route of roadRoutes) {
    for (let seg = 0; seg < route.length - 1; seg++) {
      const [ax, az] = route[seg], [bx, bz] = route[seg + 1];
      const steps = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / 70));
      for (let sIdx = 0; sIdx < steps; sIdx++) {
        const t0 = sIdx / steps, t1 = (sIdx + 1) / steps;
        const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0;
        const x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
        const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1;
        const px = -dz / len * 5.5, pz = dx / len * 5.5;
        const y0 = Math.max(1.6, terrainHeightAt(x0, z0) + 1.1);
        const y1 = Math.max(1.6, terrainHeightAt(x1, z1) + 1.1);
        mesh.quad([x0 - px, y0, z0 - pz], [x0 + px, y0, z0 + pz],
                  [x1 + px, y1, z1 + pz], [x1 - px, y1, z1 - pz], [0.30, 0.30, 0.33]);
        if (sIdx % 2 === 0) {
          mesh.quad([x0 - px * 0.14, y0 + 0.3, z0 - pz * 0.14],
                    [x0 + px * 0.14, y0 + 0.3, z0 + pz * 0.14],
                    [x1 + px * 0.14, y1 + 0.3, z1 + pz * 0.14],
                    [x1 - px * 0.14, y1 + 0.3, z1 - pz * 0.14], [0.92, 0.88, 0.70], 0.2);
        }
      }
    }
  }
  // Towns and airfield buildings.
  for (const mark of LANDMARKS) {
    const h = Math.max(2, terrainHeightAt(mark.x, mark.z));
    if (mark.kind === "lighthouse" || mark.kind === "beacon") {
      for (let s = 0; s < 5; s++) {
        mesh.cylinder([mark.x, h + s * 9, mark.z], 4.6 - s * 0.45, 9,
          s % 2 ? [0.85, 0.25, 0.18] : [0.94, 0.92, 0.88], 12);
      }
      mesh.box([mark.x, h + 48, mark.z], [6, 5, 6], [1.0, 0.85, 0.35], 1.6);
      mesh.cone([mark.x, h + 50.5, mark.z], 5, 6, [0.15, 0.16, 0.22], 10);
      mesh.box([mark.x + 16, h + 4, mark.z + 10], [18, 8, 13], [0.92, 0.88, 0.78]);
      mesh.cone([mark.x + 16, h + 8, mark.z + 10], 12, 6, [0.55, 0.22, 0.16], 4);
    } else if (mark.kind === "pans") {
      // Salt pans: a chequer of white and rose evaporation rectangles.
      for (let gx = -3; gx <= 3; gx++) for (let gz = -2; gz <= 2; gz++) {
        const x = mark.x + gx * 78, z = mark.z + gz * 64;
        const gh = Math.max(1.4, terrainHeightAt(x, z));
        const col = (gx + gz) % 3 === 0 ? [0.94, 0.72, 0.66]
          : (gx + gz) % 2 === 0 ? [0.96, 0.95, 0.90] : [0.82, 0.88, 0.90];
        mesh.quad([x - 34, gh + 0.8, z - 27], [x + 34, gh + 0.8, z - 27],
                  [x + 34, gh + 0.8, z + 27], [x - 34, gh + 0.8, z + 27], col, 0.15);
      }
    } else if (mark.kind === "shrine") {
      // Lantern shrine: vermilion gate, stone lanterns, festival banners.
      for (const side of [-1, 1]) {
        mesh.cylinder([mark.x + side * 17, h, mark.z], 2.6, 30, [0.78, 0.20, 0.12], 10);
        mesh.box([mark.x + side * 34, h + 7, mark.z + 22], [5, 14, 5], [0.62, 0.62, 0.60]);
        mesh.box([mark.x + side * 34, h + 15.5, mark.z + 22], [6.5, 3.4, 6.5], [1.0, 0.80, 0.35], 1.5);
      }
      mesh.box([mark.x, h + 31, mark.z], [52, 4.5, 6], [0.82, 0.22, 0.13]);
      mesh.box([mark.x, h + 24, mark.z], [42, 3.4, 5], [0.74, 0.19, 0.11]);
      for (let i = -3; i <= 3; i++) {
        mesh.box([mark.x + i * 8, h + 20.5, mark.z + 3.4], [4.6, 6.5, 0.5],
          i % 2 ? [0.95, 0.80, 0.30] : [0.90, 0.35, 0.25], 0.8);
      }
    } else if (mark.kind === "wreck") {
      // Far Shoal wreck: rusted hull canted on the reef, broken mast.
      const tilt = [[0.94, 0.34, 0], [-0.34, 0.94, 0], [0, 0, 1]];
      mesh.box([mark.x, 5, mark.z], [58, 11, 15], [0.42, 0.26, 0.18], 0, tilt);
      mesh.box([mark.x + 14, 13, mark.z], [16, 9, 12], [0.55, 0.48, 0.42], 0, tilt);
      mesh.box([mark.x - 12, 20, mark.z], [1.2, 30, 1.2], [0.30, 0.22, 0.16], 0,
        [[1, 0, 0], [0.45, 0.89, 0], [0, 0, 1]]);
      mesh.box([mark.x, 0.6, mark.z], [86, 0.6, 34], [0.86, 0.90, 0.88], 0.3);
    } else {
      const count = mark.kind === "town" ? 44 : 18;
      for (let i = 0; i < count; i++) {
        const x = mark.x + (rand() - 0.5) * 360, z = mark.z + (rand() - 0.5) * 320;
        const gh = terrainHeightAt(x, z);
        if (gh < 2) continue;
        const w = 14 + rand() * 16, hh = 8 + rand() * 14;
        const wall = [[0.92, 0.86, 0.74], [0.85, 0.62, 0.45], [0.72, 0.78, 0.85], [0.95, 0.75, 0.55]][(rand() * 4) | 0];
        mesh.box([x, gh + hh / 2, z], [w, hh, w * 0.8], wall);
        mesh.cone([x, gh + hh, z], w * 0.72, hh * 0.55,
          [[0.55, 0.22, 0.16], [0.30, 0.34, 0.42], [0.62, 0.38, 0.20]][(rand() * 3) | 0], 4);
        // Lit window grid on the south face, chimneys on the roof.
        for (let wx = -1; wx <= 1; wx++) for (let wy = 0; wy < 2; wy++) {
          if (rand() < 0.3) continue;
          mesh.box([x + wx * w * 0.28, gh + hh * (0.32 + wy * 0.34), z + w * 0.41],
            [w * 0.17, hh * 0.20, 0.4], [1.0, 0.82, 0.40], 1.0);
        }
        if (rand() < 0.55) {
          mesh.box([x + w * 0.3, gh + hh + hh * 0.32, z], [2.2, hh * 0.5, 2.2], [0.55, 0.42, 0.36]);
        }
      }
      if (mark.kind === "harbour") {
        // Pier, cranes and stacked mail crates along the quay.
        mesh.box([mark.x - 60, 2.2, mark.z - 90], [210, 4.4, 26], [0.48, 0.42, 0.36]);
        for (const cxOff of [-130, -20, 90]) {
          mesh.box([mark.x + cxOff, 17, mark.z - 90], [4, 30, 4], [0.80, 0.45, 0.16]);
          mesh.box([mark.x + cxOff - 16, 31, mark.z - 90], [38, 3.4, 3.4], [0.80, 0.45, 0.16]);
          mesh.box([mark.x + cxOff - 30, 22, mark.z - 90], [0.7, 16, 0.7], [0.25, 0.25, 0.28]);
          mesh.box([mark.x + cxOff - 30, 12.5, mark.z - 90], [8, 5, 8], [0.62, 0.48, 0.30]);
        }
        for (let i = 0; i < 22; i++) {
          const x = mark.x + (rand() - 0.5) * 240, z = mark.z - 70 + (rand() - 0.5) * 34;
          mesh.box([x, 6 + (i % 3) * 4.6, z], [9, 4.6, 9],
            [[0.62, 0.48, 0.30], [0.30, 0.50, 0.58], [0.70, 0.36, 0.22]][i % 3]);
        }
      }
      if (mark.kind === "mill") {
        mesh.cylinder([mark.x + 30, h + 16, mark.z], 11, 2.4, [0.45, 0.34, 0.22], 12);
        mesh.box([mark.x - 34, h + 3, mark.z + 26], [64, 6, 12], [0.58, 0.44, 0.28]);
      }
    }
  }
  // Runways: strip, threshold bars, centreline dashes, edge lights, PAPI.
  for (const field of AIRFIELDS_5) {
    const rad = field.headingDeg * Math.PI / 180;
    const fwd = [Math.sin(rad), 0, -Math.cos(rad)];
    const right = [Math.cos(rad), 0, Math.sin(rad)];
    const up = [0, 1, 0];
    const at = (along, cross, y) => [
      field.x + fwd[0] * along + right[0] * cross, y,
      field.z + fwd[2] * along + right[2] * cross];
    const y = field.elev + 0.55;
    mesh.quad(at(-field.length / 2, -field.width / 2, y), at(-field.length / 2, field.width / 2, y),
              at(field.length / 2, field.width / 2, y), at(field.length / 2, -field.width / 2, y),
              [0.16, 0.17, 0.20]);
    // Continuous edge lines and a lighter worn centre band.
    for (const side of [-1, 1]) {
      mesh.box(at(0, side * (field.width / 2 - 1.6), y + 0.18),
        [2.2, 0.36, field.length], [0.94, 0.94, 0.90], 0.4, [right, up, fwd]);
    }
    mesh.box(at(0, 0, y + 0.08), [field.width * 0.42, 0.16, field.length * 0.96],
      [0.22, 0.23, 0.26], 0, [right, up, fwd]);
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const c = at(-field.length / 2 + 26, i * field.width / 8, y + 0.15);
      mesh.box(c, [3.4, 0.3, 34], [0.97, 0.97, 0.94], 0.55, [right, up, fwd]);
    }
    // Touchdown-zone bars either side of the centreline.
    for (const alongOff of [110, 190, 270]) {
      for (const side of [-1, 1]) {
        mesh.box(at(-field.length / 2 + alongOff, side * field.width * 0.24, y + 0.16),
          [4.2, 0.32, 42], [0.95, 0.95, 0.92], 0.45, [right, up, fwd]);
      }
    }
    for (let d = -field.length / 2 + 70; d < field.length / 2 - 40; d += 56) {
      mesh.box(at(d, 0, y + 0.15), [2.8, 0.3, 34], [0.98, 0.92, 0.55], 0.6, [right, up, fwd]);
    }
    for (let d = -field.length / 2; d <= field.length / 2; d += 68) {
      for (const side of [-1, 1]) {
        mesh.box(at(d, side * (field.width / 2 + 4), y + 1.5), [2.4, 3.0, 2.4], [1.0, 0.82, 0.32], 2.0);
      }
    }
    // Threshold bar plus approach-light gantry marching out over the
    // cleared funnel, so the strip announces itself in rain and dusk.
    mesh.box(at(-field.length / 2 + 3, 0, y + 0.22), [field.width, 0.44, 5],
      [0.45, 1.0, 0.55], 1.4, [right, up, fwd]);
    for (let i = 1; i <= 9; i++) {
      const along = -field.length / 2 - i * 34;
      const groundY = Math.max(0, terrainHeightAt(
        field.x + fwd[0] * along, field.z + fwd[2] * along));
      const lampY = Math.max(y + 1.2, groundY + 2.2);
      mesh.box(at(along, 0, lampY), [i === 5 ? 30 : 11, 1.5, 1.5],
        [1.0, 0.96, 0.86], 2.2, [right, up, fwd]);
      mesh.box(at(along, 0, (lampY + groundY) / 2), [0.9, Math.max(1, lampY - groundY), 0.9],
        [0.35, 0.36, 0.40], 0, [right, up, fwd]);
      if (i <= 3) {
        for (const side of [-1, 1]) {
          mesh.box(at(along, side * 9, lampY), [2.2, 1.6, 2.2], [1.0, 0.30, 0.22], 1.8, [right, up, fwd]);
        }
      }
    }
    // PAPI unit: two white, two red lamps beside the threshold.
    for (let i = 0; i < 4; i++) {
      const c = at(-field.length / 2 + 120, -(field.width / 2 + 16 + i * 7), y + 1.6);
      mesh.box(c, [4.5, 3.2, 2.2], i < 2 ? [1, 1, 0.95] : [1, 0.16, 0.12], 1.8, [right, up, fwd]);
    }
    // Apron, taxiway link, hangar with doors, tower, windsock, drums and
    // a parked postplane so every field looks worked, not just drawn.
    mesh.box(at(-field.length * 0.05, field.width * 1.55, y + 0.05),
      [field.width * 2.6, 0.2, field.length * 0.42], [0.34, 0.35, 0.38], 0, [right, up, fwd]);
    mesh.box(at(-field.length * 0.05, field.width * 0.78, y + 0.06),
      [field.width * 0.62, 0.22, 15], [0.36, 0.36, 0.39], 0, [right, up, fwd]);
    const hangar = at(-field.length * 0.18, field.width * 1.9, field.elev + 11);
    mesh.box(hangar, [64, 22, 44], [0.55, 0.60, 0.66], 0, [right, up, fwd]);
    mesh.box(at(-field.length * 0.18, field.width * 1.9, field.elev + 24), [68, 4, 48], [0.35, 0.30, 0.28], 0, [right, up, fwd]);
    for (let door = -2; door <= 2; door++) {
      mesh.box(at(-field.length * 0.18 + door * 11, field.width * 1.9 - 22.4, field.elev + 9),
        [9.4, 17, 0.8], door === 0 ? [0.16, 0.20, 0.26] : [0.42, 0.47, 0.53], 0.15, [right, up, fwd]);
    }
    mesh.box(at(-field.length * 0.18, field.width * 1.9 - 22.6, field.elev + 19.5),
      [46, 3.6, 0.8], [1.0, 0.80, 0.35], 1.1, [right, up, fwd]); // lit hangar sign band
    const tower = at(field.length * 0.22, field.width * 1.7, field.elev + 17);
    mesh.box(tower, [11, 34, 11], [0.88, 0.85, 0.78], 0, [right, up, fwd]);
    mesh.box(at(field.length * 0.22, field.width * 1.7, field.elev + 37), [15, 6, 15], [0.20, 0.45, 0.60], 0.7, [right, up, fwd]);
    mesh.box(at(field.length * 0.22, field.width * 1.7, field.elev + 42.5), [1.2, 6, 1.2], [0.30, 0.30, 0.34], 0, [right, up, fwd]);
    mesh.box(at(field.length * 0.22, field.width * 1.7, field.elev + 45.5), [2.4, 2.4, 2.4], [1.0, 0.25, 0.20], 2.0, [right, up, fwd]);
    // Windsock on its pole beside the threshold.
    const sockBase = at(-field.length / 2 + 90, field.width * 0.95, field.elev);
    mesh.box([sockBase[0], field.elev + 8, sockBase[2]], [0.8, 16, 0.8], [0.85, 0.85, 0.85]);
    mesh.box(at(-field.length / 2 + 90, field.width * 0.95 + 6, field.elev + 15.4),
      [11, 2.6, 2.6], [0.95, 0.45, 0.12], 0.5, [right, up, fwd]);
    // Fuel drums and mail crates on the apron.
    for (let i = 0; i < 9; i++) {
      const drum = at(-field.length * 0.02 + (i % 3) * 5.2,
        field.width * 1.28 + Math.floor(i / 3) * 5.2, field.elev + 2.1);
      mesh.cylinder([drum[0], field.elev, drum[2]], 2.0, 4.2,
        i % 2 ? [0.72, 0.30, 0.16] : [0.24, 0.42, 0.55], 9);
    }
    for (let i = 0; i < 6; i++) {
      mesh.box(at(field.length * 0.08 + (i % 3) * 7, field.width * 1.35 + Math.floor(i / 3) * 7,
        field.elev + 2.4), [6, 4.8, 6], [0.62, 0.48, 0.30], 0, [right, up, fwd]);
    }
    // Parked postplane waiting for the next mail sack.
    const parked = at(field.length * 0.14, field.width * 1.45, field.elev + 3.4);
    mesh.box(parked, [2.2, 2.3, 11], [0.88, 0.84, 0.72], 0, [right, up, fwd]);
    mesh.box(at(field.length * 0.14, field.width * 1.45, field.elev + 4.6),
      [14.5, 0.4, 2.5], [0.62, 0.18, 0.14], 0, [right, up, fwd]);
    mesh.box(at(field.length * 0.14 - 5.2, field.width * 1.45, field.elev + 4.2),
      [5.4, 0.35, 1.8], [0.62, 0.18, 0.14], 0, [right, up, fwd]);
    mesh.box(at(field.length * 0.14 - 5.2, field.width * 1.45, field.elev + 5.6),
      [0.35, 3.0, 2.0], [0.62, 0.18, 0.14], 0, [right, up, fwd]);
  }
  return new Float32Array(mesh.data);
}

// Basis vectors for the aircraft: right, up, back (nose is -back).
export function aircraftBasis(state) {
  const ch = Math.cos(state.heading), sh = Math.sin(state.heading);
  const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
  const cr = Math.cos(state.roll), sr = Math.sin(state.roll);
  const fwd = [sh * cp, sp, -ch * cp];
  const right0 = [ch, 0, sh];
  const up0 = [-sh * sp, cp, ch * sp];
  const right = [right0[0] * cr - up0[0] * sr, right0[1] * cr - up0[1] * sr, right0[2] * cr - up0[2] * sr];
  const up = [right0[0] * sr + up0[0] * cr, right0[1] * sr + up0[1] * cr, right0[2] * sr + up0[2] * cr];
  return { right, up, back: [-fwd[0], -fwd[1], -fwd[2]], fwd };
}

function buildAircraftMesh(mesh, state, aircraft, time) {
  const { right, up, back } = aircraftBasis(state);
  const basis = [right, up, back];
  const at = (rx, uy, bz) => [
    state.x + right[0] * rx + up[0] * uy + back[0] * bz,
    state.y + right[1] * rx + up[1] * uy + back[1] * bz,
    state.z + right[2] * rx + up[2] * uy + back[2] * bz];
  const body = aircraft.body, trim = aircraft.trim;
  const span = aircraft.wingSpan;
  mesh.box(at(0, 0, 0.4), [1.9, 2.0, 9.6], body, 0, basis);                 // fuselage
  mesh.box(at(0, 0.12, 3.9), [1.25, 1.35, 3.4], body, 0, basis);            // tapered tail cone
  mesh.box(at(0, 0.25, -4.6), [1.55, 1.55, 2.4], trim, 0, basis);           // engine cowling
  mesh.box(at(0, -0.35, -5.55), [1.30, 0.55, 0.7], [0.14, 0.14, 0.16], 0, basis); // intake
  mesh.box(at(0.82, -0.55, -3.9), [0.30, 0.30, 1.5], [0.30, 0.26, 0.24], 0, basis); // exhaust
  mesh.box(at(0, 1.05, -0.7), [1.45, 1.05, 3.1], [0.10, 0.28, 0.42], 0.35, basis); // canopy glass
  mesh.box(at(0, 1.58, -0.7), [0.20, 0.14, 3.2], trim, 0, basis);           // canopy spine frame
  mesh.box(at(0, 1.30, -2.15), [1.50, 0.16, 0.22], trim, 0, basis);         // windscreen frame
  mesh.box(at(0, 1.30, 0.75), [1.50, 0.16, 0.22], trim, 0, basis);          // rear frame
  mesh.box(at(0, 0.55, 0.9), [span, 0.34, 2.15], body, 0, basis);           // main wing
  mesh.box(at(-span / 2 + 0.8, 0.62, 0.9), [1.7, 0.42, 2.2], trim, 0, basis);
  mesh.box(at(span / 2 - 0.8, 0.62, 0.9), [1.7, 0.42, 2.2], trim, 0, basis);
  for (const side of [-1, 1]) {                                             // wing stripes + struts
    mesh.box(at(side * span * 0.30, 0.76, 0.9), [1.15, 0.10, 2.2], trim, 0.1, basis);
    mesh.box(at(side * span * 0.38, 0.76, 0.9), [0.55, 0.10, 2.2], [0.96, 0.94, 0.88], 0.1, basis);
    const strutDir = [right[0] * side * 0.88 + up[0] * 0.47,
                      right[1] * side * 0.88 + up[1] * 0.47,
                      right[2] * side * 0.88 + up[2] * 0.47];
    const strutSide = [right[0] * -side * 0.47 + up[0] * 0.88,
                       right[1] * -side * 0.47 + up[1] * 0.88,
                       right[2] * -side * 0.47 + up[2] * 0.88];
    mesh.box(at(side * span * 0.21, -0.28, 0.55), [span * 0.46, 0.20, 0.42],
      trim, 0, [strutDir, strutSide, back]);
    mesh.box(at(side * (span / 2 - 1.9), 0.30, -0.28), [0.16, 0.16, 1.15],
      [0.85, 0.85, 0.85], 0, basis);                                        // pitot / aerial
  }
  mesh.box(at(0, 0.75, 4.9), [4.4, 0.28, 1.5], trim, 0, basis);             // tailplane
  mesh.box(at(-1.9, 0.82, 4.9), [0.65, 0.36, 1.55], body, 0, basis);
  mesh.box(at(1.9, 0.82, 4.9), [0.65, 0.36, 1.55], body, 0, basis);
  mesh.box(at(0, 1.65, 4.9), [0.28, 2.3, 1.7], trim, 0, basis);             // fin
  mesh.box(at(0, 2.15, 4.9), [0.34, 0.85, 1.75], body, 0.15, basis);        // fin flash
  const beacon = Math.sin(time * 6.5) > 0.55 ? 2.4 : 0.25;                 // anti-collision beacon
  mesh.box(at(0, 2.95, 4.9), [0.42, 0.42, 0.42], [1, 0.16, 0.12], beacon, basis);
  mesh.box(at(0, 0.1, -0.4), [2.02, 0.85, 3.4], trim, 0, basis);            // cheatline band
  mesh.box(at(0, -0.42, -0.4), [2.04, 0.22, 3.4], [0.96, 0.94, 0.88], 0.1, basis);
  mesh.box(at(0, 0.45, -5.95), [0.85, 0.55, 0.35], [1.0, 0.95, 0.78], 1.9, basis); // landing lamp
  for (const side of [-1, 1]) {                                             // gear legs + wheels
    if (state.gearDown) {
      mesh.box(at(side * 1.35, -1.55, -0.5), [0.34, 1.7, 0.34], [0.25, 0.25, 0.28], 0, basis);
      mesh.box(at(side * 0.95, -1.35, -0.5), [1.5, 0.24, 0.30], trim, 0, basis); // gear fairing arm
      mesh.box(at(side * 1.35, -2.30, -0.5), [0.62, 1.15, 1.85], body, 0, basis); // wheel pant
      mesh.box(at(side * 1.35, -2.62, -0.5), [0.55, 0.72, 1.05], [0.08, 0.08, 0.09], 0, basis);
    }
    const strobe = Math.sin(time * 9 + (side < 0 ? 0 : 2.2)) > 0.82 ? 3.0 : 1.5;
    mesh.box(at(side * (span / 2 - 0.2), 0.55, 0.2), [0.55, 0.55, 0.55],
      side < 0 ? [1, 0.15, 0.12] : [0.15, 1, 0.35], strobe, basis);         // nav lights + strobes
  }
  if (state.gearDown) {
    mesh.box(at(0, -1.75, 4.55), [0.30, 0.95, 0.30], [0.25, 0.25, 0.28], 0, basis); // tailwheel
    mesh.box(at(0, -2.28, 4.55), [0.42, 0.62, 0.62], [0.08, 0.08, 0.09], 0, basis);
  }
  // Spinning propeller: two blades + translucent disc hint via emissive tips.
  const spin = time * (6 + state.throttle * 55);
  const bladeDir = [right[0] * Math.cos(spin) + up[0] * Math.sin(spin),
                    right[1] * Math.cos(spin) + up[1] * Math.sin(spin),
                    right[2] * Math.cos(spin) + up[2] * Math.sin(spin)];
  const bladeSide = [right[0] * -Math.sin(spin) + up[0] * Math.cos(spin),
                     right[1] * -Math.sin(spin) + up[1] * Math.cos(spin),
                     right[2] * -Math.sin(spin) + up[2] * Math.cos(spin)];
  mesh.box(at(0, 0.25, -5.95), [5.6, 0.42, 0.16], [0.16, 0.13, 0.11], 0, [bladeDir, bladeSide, back]);
  mesh.box(at(0, 0.25, -5.98), [0.42, 5.6, 0.14], [0.20, 0.16, 0.13], 0, [bladeDir, bladeSide, back]);
  // Propeller disc rim: segmented arc so the spinning disc reads at speed.
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + spin * 0.35;
    const rimDir = [right[0] * Math.cos(a) + up[0] * Math.sin(a),
                    right[1] * Math.cos(a) + up[1] * Math.sin(a),
                    right[2] * Math.cos(a) + up[2] * Math.sin(a)];
    const rimSide = [right[0] * -Math.sin(a) + up[0] * Math.cos(a),
                     right[1] * -Math.sin(a) + up[1] * Math.cos(a),
                     right[2] * -Math.sin(a) + up[2] * Math.cos(a)];
    const tip = at(Math.cos(a) * 2.78, 0.25 + Math.sin(a) * 2.78, -5.95);
    mesh.box(tip, [1.25, 0.22, 0.10], [0.72, 0.60, 0.36], 0.22, [rimSide, rimDir, back]);
  }
  mesh.box(at(0, 0.25, -6.05), [0.7, 0.7, 0.7], trim, 0.4, basis);
  if (state.damage.engine > 45) { // smoke-darkened cowling tells the story
    mesh.box(at(0, 0.9, -3.4), [1.7, 0.7, 2.6], [0.12, 0.11, 0.11], 0, basis);
  }
}

function buildRingMesh(mesh, ring, time, active) {
  const scale = ring.scale || 1;
  const radius = 88 * scale, tube = 7.0 * Math.max(0.45, scale), segments = 48;
  const pulse = active ? 1.35 + Math.sin(time * 4) * 0.4 : 0.5;
  const col = active ? [1.0, 0.72, 0.16] : [0.45, 0.75, 0.95];
  const rad = ring.heading || 0;
  const right = [Math.cos(rad), 0, Math.sin(rad)];
  const fwd = [Math.sin(rad), 0, -Math.cos(rad)];
  const p = (a, r, depth = 0) => [ring.x + right[0] * Math.cos(a) * r + fwd[0] * depth,
                         ring.alt + Math.sin(a) * r,
                         ring.z + right[2] * Math.cos(a) * r + fwd[2] * depth];
  for (let i = 0; i < segments; i++) {
    const a1 = i / segments * Math.PI * 2, a2 = (i + 1) / segments * Math.PI * 2;
    // Outer amber hoop with a front face and a rear face for real thickness.
    mesh.quad(p(a1, radius - tube, -3), p(a2, radius - tube, -3),
              p(a2, radius + tube, -3), p(a1, radius + tube, -3), col, pulse);
    mesh.quad(p(a1, radius + tube, 3), p(a2, radius + tube, 3),
              p(a2, radius - tube, 3), p(a1, radius - tube, 3), col, pulse * 0.8);
    // Inner cyan hoop, counter-pulsing, so the gate reads as a machine.
    const inner = 68 * scale, innerTube = 2.8 * Math.max(0.45, scale);
    mesh.quad(p(a1, inner - innerTube), p(a2, inner - innerTube),
              p(a2, inner + innerTube), p(a1, inner + innerTube),
              [0.35, 0.90, 1.0], pulse * 0.95);
    if (i % 4 === 0) { // beacon studs around the ring
      const c = p(a1, radius);
      mesh.box(c, [5.2, 5.2, 5.2], [1, 0.95, 0.80], 2.2);
    }
    if (i % 12 === 0) { // cardinal chevron blocks, top/bottom/left/right
      const c = p(a1, radius + 13);
      mesh.box(c, [9, 9, 7], col, 1.8);
    }
  }
  // Support pillar from the bottom of the hoop down to the ground, with
  // a glowing base marker where it meets the terrain. It stops at the
  // hoop's underside so it never spears through the gate's centre.
  const groundY = Math.max(0, terrainHeightAt(ring.x, ring.z));
  const beamH = Math.max(8, ring.alt - radius - groundY);
  mesh.box([ring.x, groundY + beamH / 2, ring.z], [2.6, beamH, 2.6], col, 0.7);
  mesh.box([ring.x, groundY + 2.5, ring.z], [20, 5, 20], col, 1.2);
  mesh.cylinder([ring.x, groundY, ring.z], 15, 2.2, [1, 0.95, 0.80], 18, 1.4);
}

export function createWebGL2Renderer(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
  if (!gl) return null;
  function program(vert, frag) {
    const compile = (type, src) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
      }
      return shader;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vert));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(prog);
    const uniforms = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      uniforms[info.name] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, uniforms };
  }
  const scene = program(VERT, FRAG);
  const sky = program(SKY_VERT, SKY_FRAG);
  const staticData = buildStaticWorldMesh();
  const staticBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, staticData, gl.STATIC_DRAW);
  const dynamicBuffer = gl.createBuffer();
  const skyBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const cloudRand = seededRandom(777);
  const clouds = Array.from({ length: 78 }, (_, index) => {
    const w = 190 + cloudRand() * 430;
    const puffs = [];
    const puffCount = 5 + ((cloudRand() * 3) | 0);
    for (let i = 0; i < puffCount; i++) {
      puffs.push({
        dx: (i / (puffCount - 1) - 0.5) * w * 0.92 + (cloudRand() - 0.5) * 40,
        dy: (cloudRand() - 0.5) * 26 + (i % 2) * 14,
        dz: (cloudRand() - 0.5) * w * 0.30,
        rx: w * (0.20 + cloudRand() * 0.15),
        ry: 20 + cloudRand() * 22,
        rz: w * (0.13 + cloudRand() * 0.09),
        shade: 0.86 + cloudRand() * 0.24,
      });
    }
    return {
      x: (cloudRand() - 0.5) * 11500, z: (cloudRand() - 0.5) * 11500,
      // Two decks: a low scud layer the aircraft can skim, high cumulus above.
      y: index % 3 === 0 ? 265 + cloudRand() * 150 : 540 + cloudRand() * 330,
      w, drift: 4 + cloudRand() * 7, puffs,
    };
  });

  function bindMesh(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
  }

  // view: {state, aircraft, palette, cameraMode, ring, storms, particles,
  //        drops, time, rain}
  function draw(view) {
    const width = canvas.width, height = canvas.height;
    gl.viewport(0, 0, width, height);
    const pal = SKY_PALETTES[view.palette] || SKY_PALETTES.sunset;
    const state = view.state;
    const { fwd, up } = aircraftBasis(state);
    let eye, centre, camUp = [0, 1, 0];
    if (view.cameraMode === "cockpit") {
      eye = [state.x + fwd[0] * 1.5, state.y + 1.7, state.z + fwd[2] * 1.5];
      centre = [eye[0] + fwd[0] * 100, eye[1] + fwd[1] * 100 - 4, eye[2] + fwd[2] * 100];
      camUp = up;
    } else if (view.cameraMode === "orbit") {
      const a = view.time * 0.12;
      eye = [state.x + Math.sin(a) * 34, state.y + 11, state.z + Math.cos(a) * 34];
      centre = [state.x, state.y + 1, state.z];
    } else { // chase: close behind and slightly above, looking past the
      // aircraft so the machine fills the lower centre and the ground,
      // ring and runway carry the rest of the frame.
      const backDist = 19.5 + state.speed * 0.095;
      const hx = Math.sin(state.heading), hz = -Math.cos(state.heading);
      eye = [state.x - hx * backDist, state.y + 8.2 - state.pitch * 12, state.z - hz * backDist];
      const groundAtEye = terrainHeightAt(eye[0], eye[2]) + 4;
      if (eye[1] < groundAtEye) eye[1] = groundAtEye;
      centre = [state.x + hx * 78, state.y - 9 + state.pitch * 55, state.z + hz * 78];
    }
    const proj = matPerspective(1.04, width / height, 0.5, 15000);
    const mvp = matMultiply(proj, matLookAt(eye, centre, camUp));

    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(sky.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(sky.uniforms.uTop, pal.top);
    gl.uniform3fv(sky.uniforms.uHorizon, pal.horizon);
    gl.uniform3fv(sky.uniforms.uSunCol, pal.sun);
    const sunAz = Math.atan2(pal.sunDir[0], -pal.sunDir[2]);
    let rel = sunAz - state.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    gl.uniform2f(sky.uniforms.uSunScreen, Math.tan(rel) * 0.8, pal.sunDir[1] * 1.15 - state.pitch);
    gl.uniform1f(sky.uniforms.uTime, view.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(scene.prog);
    gl.uniformMatrix4fv(scene.uniforms.uMVP, false, mvp);
    gl.uniform3fv(scene.uniforms.uSun, pal.sunDir);
    gl.uniform3fv(scene.uniforms.uFog, pal.fog);
    gl.uniform1f(scene.uniforms.uFogDensity, pal.fogDensity);
    gl.uniform1f(scene.uniforms.uAlpha, 1);
    bindMesh(staticBuffer);
    gl.drawArrays(gl.TRIANGLES, 0, staticData.length / 10);

    // Dynamic opaque: aircraft, rings, drops, particles.
    const dyn = new MeshBuilder();
    if (view.cameraMode !== "cockpit") buildAircraftMesh(dyn, state, view.aircraft, view.time);
    else { // nose + cowling visible from the cockpit
      const nose = { ...state };
      buildAircraftMesh(dyn, nose, view.aircraft, view.time);
    }
    if (view.ring) buildRingMesh(dyn, view.ring, view.time, true);
    // Gull flocks wheeling over the harbours: two flapping wing quads and
    // a body per bird, circling on deterministic paths.
    for (const flock of [[420, 265, -160], [-2750, 190, -3050], [900, 220, 3500]]) {
      if (Math.hypot(state.x - flock[0], state.z - flock[2]) > 2600) continue;
      for (let bird = 0; bird < 14; bird++) {
        const phase = bird * 2.39996;
        const orbit = 55 + (bird % 5) * 26;
        const a = view.time * 0.16 + phase;
        const bx = flock[0] + Math.cos(a) * orbit;
        const bz = flock[2] + Math.sin(a) * orbit;
        const by = flock[1] + Math.sin(view.time * 0.7 + phase * 3) * 9 + (bird % 3) * 7;
        const flap = Math.sin(view.time * 9 + phase * 5) * 0.75;
        const headingA = a + Math.PI / 2;
        const fwdB = [Math.sin(headingA), 0, -Math.cos(headingA)];
        const rightB = [Math.cos(headingA), 0, Math.sin(headingA)];
        dyn.box([bx, by, bz], [0.9, 0.7, 3.4], [0.94, 0.94, 0.92], 0.25,
          [rightB, [0, 1, 0], [-fwdB[0], 0, -fwdB[2]]]);
        for (const side of [-1, 1]) {
          const wingDir = [rightB[0] * side * Math.cos(flap), Math.sin(flap) * side,
                           rightB[2] * side * Math.cos(flap)];
          dyn.box([bx + wingDir[0] * 2.4, by + wingDir[1] * 2.4, bz + wingDir[2] * 2.4],
            [4.8, 0.18, 1.5], bird % 4 === 0 ? [0.30, 0.32, 0.38] : [0.90, 0.90, 0.88], 0.25,
            [wingDir, [0, 1, 0], [-fwdB[0], 0, -fwdB[2]]]);
        }
      }
    }
    for (const drop of view.drops || []) {
      dyn.box([drop.x, drop.y, drop.z], [2.2, 1.6, 2.2], [0.85, 0.65, 0.35], 0.2);
      dyn.quad([drop.x - 3.4, drop.y + 3.4, drop.z], [drop.x + 3.4, drop.y + 3.4, drop.z],
               [drop.x + 1, drop.y + 1, drop.z], [drop.x - 1, drop.y + 1, drop.z], [0.95, 0.90, 0.80], 0.2);
    }
    for (const p of view.particles || []) {
      const s = p.size || 1.4;
      if (p.puff) {
        dyn.ellipsoid([p.x, p.y, p.z], [s * 1.7, s * 0.75, s * 1.7], p.col, p.emissive || 0, 7, 4);
      } else {
        dyn.box([p.x, p.y, p.z], [s, s, s], p.col, p.emissive || 0);
      }
    }
    const dynData = new Float32Array(dyn.data);
    gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, dynData, gl.DYNAMIC_DRAW);
    bindMesh(dynamicBuffer);
    gl.drawArrays(gl.TRIANGLES, 0, dynData.length / 10);

    // Transparent: clouds, storm columns, rain streaks.
    const trans = new MeshBuilder();
    for (const cloud of clouds) {
      const cx = ((cloud.x + view.time * cloud.drift + 6200) % 12400) - 6200;
      if (Math.hypot(cx - state.x, cloud.z - state.z) > 7200) continue;
      const shade = view.palette === "night" ? 0.28 : view.palette === "storm" ? 0.42 : 1.06;
      const warm = view.palette === "sunset" || view.palette === "dusk";
      for (const puff of cloud.puffs) {
        const s = shade * puff.shade;
        trans.ellipsoid([cx + puff.dx, cloud.y + puff.dy, cloud.z + puff.dz],
          [puff.rx, puff.ry, puff.rz],
          warm ? [s, s * 0.88, s * 0.80] : [s, s * 0.96, s * 0.98], 0.42, 9, 5);
      }
    }
    const stormMesh = new MeshBuilder();
    for (const storm of view.storms || []) {
      if (Math.hypot(state.x - storm.x, state.z - storm.z) > 2800) continue;
      stormMesh.cylinder([storm.x, 0, storm.z], storm.radius * 0.72, 780, [0.16, 0.19, 0.26], 40, 0);
      stormMesh.cylinder([storm.x, 0, storm.z], storm.radius * 0.45, 860, [0.11, 0.13, 0.19], 32, 0);
    }
    if (view.rain > 0) {
      const rainRand = seededRandom((view.time * 24) | 0);
      for (let i = 0; i < 460; i++) {
        const x = state.x + (rainRand() - 0.5) * 300;
        const y = state.y + (rainRand() - 0.3) * 140;
        const z = state.z + (rainRand() - 0.5) * 300;
        // Wind-slanted streaks, thicker near the camera than far away.
        trans.box([x, y, z], [0.20, 9.5, 0.20], [0.78, 0.87, 0.96], 0.65,
          [[1, 0, 0], [0.30, 0.95, 0.10], [-0.10, 0, 1]]);
      }
    }
    const transData = new Float32Array(trans.data);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    // Storm columns first, very translucent so terrain stays readable.
    const stormData = new Float32Array(stormMesh.data);
    gl.uniform1f(scene.uniforms.uAlpha, 0.09);
    gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, stormData, gl.DYNAMIC_DRAW);
    bindMesh(dynamicBuffer);
    gl.drawArrays(gl.TRIANGLES, 0, stormData.length / 10);
    gl.uniform1f(scene.uniforms.uAlpha, view.palette === "storm" ? 0.62 : 0.5);
    gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, transData, gl.DYNAMIC_DRAW);
    bindMesh(dynamicBuffer);
    gl.drawArrays(gl.TRIANGLES, 0, transData.length / 10);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  return { draw, staticVertexCount: staticData.length / 10 };
}
