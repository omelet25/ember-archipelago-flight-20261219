// WebGL2 renderer: fBm archipelago terrain, sea, sky gradient, runways,
// rings, storm columns, clouds and a built-from-boxes aircraft. One mesh
// format (position, normal, colour+emissive) for everything; static world
// in one buffer, per-frame actors in a small dynamic buffer.

import { ISLANDS_7, AIRFIELDS_5, LANDMARKS, terrainHeightAt, fbmHeightNoise } from "./world-7-islands-5-airfields-3-storms.js";

const VERT = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec4 aCol;
uniform mat4 uMVP;
uniform vec3 uSun;
out vec3 vCol; out float vLight; out float vDepth; out float vEmissive; out vec3 vWorld;
void main(){
  gl_Position = uMVP * vec4(aPos, 1.0);
  vWorld = aPos;
  vCol = aCol.rgb; vEmissive = aCol.a;
  vLight = 0.42 + 0.72 * max(0.0, dot(normalize(aNorm), normalize(uSun)));
  vDepth = gl_Position.w;
}`;
const FRAG = `#version 300 es
precision mediump float;
in vec3 vCol; in float vLight; in float vDepth; in float vEmissive; in vec3 vWorld;
uniform vec3 uFog; uniform float uFogDensity; uniform float uAlpha;
out vec4 outColor;
float cellHash(vec2 cell){
  return fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
}
void main(){
  // Procedural ground texture: two scales of cells break up flat colour.
  float tex = 0.84 + cellHash(floor(vWorld.xz / 15.0)) * 0.26
                   + cellHash(floor(vWorld.xz / 5.0)) * 0.10;
  vec3 lit = vCol * tex * vLight + vCol * vEmissive * 1.6;
  float f = 1.0 - exp(-vDepth * uFogDensity);
  outColor = vec4(mix(lit, uFog, clamp(f, 0.0, 1.0)), uAlpha);
}`;
const SKY_VERT = `#version 300 es
layout(location=0) in vec2 aP; out vec2 vP;
void main(){ vP = aP; gl_Position = vec4(aP, 0.999, 1.0); }`;
const SKY_FRAG = `#version 300 es
precision mediump float;
in vec2 vP; uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunCol;
uniform vec2 uSunScreen; out vec4 outColor;
void main(){
  float t = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(t, 1.35));
  float d = distance(vP * vec2(1.6, 1.0), uSunScreen * vec2(1.6, 1.0));
  col += uSunCol * (exp(-d * 5.5) * 0.85 + exp(-d * 22.0) * 1.4);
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
  for (let i = 0; i < 260; i++) {
    const x = (rand() - 0.5) * 11800, z = (rand() - 0.5) * 11800;
    if (terrainHeightAt(x, z) > -4) continue;
    const w = 90 + rand() * 260;
    mesh.quad([x - w, 0.35, z - 7], [x + w, 0.35, z - 7], [x + w, 0.35, z + 7], [x - w, 0.35, z + 7],
      [0.16, 0.45, 0.58], 0.12);
  }
  // Trees, rocks, houses scattered by seeded random on dry land.
  for (let i = 0; i < 1700; i++) {
    const isle = ISLANDS_7[(rand() * 7) | 0];
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * isle.radius * 0.92;
    const x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
    const h = terrainHeightAt(x, z);
    if (h < 4 || h > 300) continue;
    let nearField = false;
    for (const f of AIRFIELDS_5) if (Math.hypot(x - f.x, z - f.z) < f.length * 0.62) nearField = true;
    if (nearField) continue;
    if (rand() < 0.82) {
      const s = 11 + rand() * 13;
      mesh.box([x, h + s * 0.22, z], [1.1, s * 0.45, 1.1], [0.32, 0.22, 0.14]);
      mesh.cone([x, h + s * 0.4, z], s * 0.34, s, [0.10 + rand() * 0.08, 0.34 + rand() * 0.14, 0.16], 6);
    } else {
      const s = 3 + rand() * 7;
      mesh.box([x, h + s * 0.3, z], [s, s * 0.7, s * 0.8], [0.48, 0.45, 0.42]);
    }
  }
  // Farm patches and field boundaries on the low land.
  const farmColours = [[0.72, 0.62, 0.28], [0.45, 0.62, 0.26], [0.62, 0.48, 0.30], [0.35, 0.55, 0.30]];
  for (let i = 0; i < 420; i++) {
    const isle = ISLANDS_7[(rand() * 7) | 0];
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * isle.radius * 0.8;
    const x = isle.x + Math.cos(a) * d, z = isle.z + Math.sin(a) * d;
    const h = terrainHeightAt(x, z);
    if (h < 3 || h > 90) continue;
    let nearField = false;
    for (const f of AIRFIELDS_5) if (Math.hypot(x - f.x, z - f.z) < f.length * 0.6) nearField = true;
    if (nearField) continue;
    const w = 70 + rand() * 130, dep = 50 + rand() * 100, y = h + 1.2;
    mesh.quad([x - w / 2, y, z - dep / 2], [x + w / 2, y, z - dep / 2],
              [x + w / 2, y, z + dep / 2], [x - w / 2, y, z + dep / 2],
              farmColours[(rand() * farmColours.length) | 0]);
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
    } else {
      const count = mark.kind === "town" ? 26 : 10;
      for (let i = 0; i < count; i++) {
        const x = mark.x + (rand() - 0.5) * 340, z = mark.z + (rand() - 0.5) * 300;
        const gh = terrainHeightAt(x, z);
        if (gh < 2) continue;
        const w = 14 + rand() * 16, hh = 8 + rand() * 12;
        const wall = [[0.92, 0.86, 0.74], [0.85, 0.62, 0.45], [0.72, 0.78, 0.85], [0.95, 0.75, 0.55]][(rand() * 4) | 0];
        mesh.box([x, gh + hh / 2, z], [w, hh, w * 0.8], wall);
        mesh.cone([x, gh + hh, z], w * 0.72, hh * 0.55, [0.55, 0.22, 0.16], 4);
        mesh.box([x, gh + hh * 0.55, z + w * 0.41], [w * 0.5, hh * 0.4, 0.4], [1.0, 0.82, 0.40], 0.9);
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
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const c = at(-field.length / 2 + 26, i * field.width / 8, y + 0.15);
      mesh.box(c, [3.2, 0.3, 30], [0.95, 0.95, 0.92], 0.25, [right, up, fwd]);
    }
    for (let d = -field.length / 2 + 70; d < field.length / 2 - 40; d += 64) {
      mesh.box(at(d, 0, y + 0.15), [2.4, 0.3, 34], [0.96, 0.90, 0.55], 0.35, [right, up, fwd]);
    }
    for (let d = -field.length / 2; d <= field.length / 2; d += 82) {
      for (const side of [-1, 1]) {
        mesh.box(at(d, side * (field.width / 2 + 4), y + 1.1), [1.6, 2.2, 1.6], [1.0, 0.80, 0.30], 1.5);
      }
    }
    // PAPI unit: two white, two red lamps beside the threshold.
    for (let i = 0; i < 4; i++) {
      const c = at(-field.length / 2 + 120, -(field.width / 2 + 16 + i * 7), y + 1.6);
      mesh.box(c, [4.5, 3.2, 2.2], i < 2 ? [1, 1, 0.95] : [1, 0.16, 0.12], 1.8, [right, up, fwd]);
    }
    // Hangar + tower.
    const hangar = at(-field.length * 0.18, field.width * 1.9, field.elev + 11);
    mesh.box(hangar, [64, 22, 44], [0.55, 0.60, 0.66], 0, [right, up, fwd]);
    mesh.box(at(-field.length * 0.18, field.width * 1.9, field.elev + 24), [68, 4, 48], [0.35, 0.30, 0.28], 0, [right, up, fwd]);
    const tower = at(field.length * 0.22, field.width * 1.7, field.elev + 17);
    mesh.box(tower, [11, 34, 11], [0.88, 0.85, 0.78], 0, [right, up, fwd]);
    mesh.box(at(field.length * 0.22, field.width * 1.7, field.elev + 37), [15, 6, 15], [0.20, 0.45, 0.60], 0.7, [right, up, fwd]);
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
  mesh.box(at(0, 0.25, -4.6), [1.55, 1.55, 2.4], trim, 0, basis);           // engine cowling
  mesh.box(at(0, 1.05, -0.7), [1.45, 1.05, 3.1], [0.10, 0.28, 0.42], 0.35, basis); // canopy glass
  mesh.box(at(0, 0.55, 0.9), [span, 0.34, 2.15], body, 0, basis);           // main wing
  mesh.box(at(-span / 2 + 0.8, 0.62, 0.9), [1.7, 0.42, 2.2], trim, 0, basis);
  mesh.box(at(span / 2 - 0.8, 0.62, 0.9), [1.7, 0.42, 2.2], trim, 0, basis);
  mesh.box(at(0, 0.75, 4.9), [4.4, 0.28, 1.5], trim, 0, basis);             // tailplane
  mesh.box(at(0, 1.65, 4.9), [0.28, 2.3, 1.7], trim, 0, basis);             // fin
  mesh.box(at(0, 0.1, -0.4), [2.02, 0.85, 3.4], trim, 0, basis);            // cheatline band
  for (const side of [-1, 1]) {                                             // gear legs + wheels
    if (state.gearDown) {
      mesh.box(at(side * 1.35, -1.55, -0.5), [0.34, 1.7, 0.34], [0.25, 0.25, 0.28], 0, basis);
      mesh.box(at(side * 1.35, -2.35, -0.5), [0.55, 1.05, 1.05], [0.08, 0.08, 0.09], 0, basis);
    }
    mesh.box(at(side * (span / 2 - 0.2), 0.55, 0.2), [0.5, 0.5, 0.5],
      side < 0 ? [1, 0.15, 0.12] : [0.15, 1, 0.35], 1.8, basis);            // nav lights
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
  mesh.box(at(0, 0.25, -6.05), [0.7, 0.7, 0.7], trim, 0.4, basis);
  if (state.damage.engine > 45) { // smoke-darkened cowling tells the story
    mesh.box(at(0, 0.9, -3.4), [1.7, 0.7, 2.6], [0.12, 0.11, 0.11], 0, basis);
  }
}

function buildRingMesh(mesh, ring, time, active) {
  const radius = 68, tube = 3.6, segments = 42;
  const pulse = active ? 1.15 + Math.sin(time * 4) * 0.35 : 0.45;
  const col = active ? [1.0, 0.72, 0.16] : [0.45, 0.75, 0.95];
  const rad = ring.heading || 0;
  const right = [Math.cos(rad), 0, Math.sin(rad)];
  for (let i = 0; i < segments; i++) {
    const a1 = i / segments * Math.PI * 2, a2 = (i + 1) / segments * Math.PI * 2;
    const p = (a, r) => [ring.x + right[0] * Math.cos(a) * r,
                         ring.alt + Math.sin(a) * r,
                         ring.z + right[2] * Math.cos(a) * r];
    mesh.quad(p(a1, radius - tube), p(a2, radius - tube), p(a2, radius + tube), p(a1, radius + tube), col, pulse);
    if (i % 6 === 0) { // beacon studs around the ring
      const c = p(a1, radius);
      mesh.box(c, [3.4, 3.4, 3.4], [1, 0.95, 0.80], 2.0);
    }
  }
  // Guide beam down to the ground so the target reads from far away.
  mesh.box([ring.x, ring.alt / 2, ring.z], [2.2, ring.alt, 2.2], col, 0.55);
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
  const clouds = Array.from({ length: 52 }, () => ({
    x: (cloudRand() - 0.5) * 11500, z: (cloudRand() - 0.5) * 11500,
    y: 540 + cloudRand() * 300, w: 260 + cloudRand() * 520, drift: 4 + cloudRand() * 7,
  }));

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
    } else { // chase: behind and above, looking past the aircraft
      const backDist = 30 + state.speed * 0.16;
      const hx = Math.sin(state.heading), hz = -Math.cos(state.heading);
      eye = [state.x - hx * backDist, state.y + 9.5 - state.pitch * 14, state.z - hz * backDist];
      const groundAtEye = terrainHeightAt(eye[0], eye[2]) + 4;
      if (eye[1] < groundAtEye) eye[1] = groundAtEye;
      centre = [state.x + hx * 90, state.y + 3 + state.pitch * 60, state.z + hz * 90];
    }
    const proj = matPerspective(1.12, width / height, 0.5, 15000);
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
    for (const drop of view.drops || []) {
      dyn.box([drop.x, drop.y, drop.z], [2.2, 1.6, 2.2], [0.85, 0.65, 0.35], 0.2);
      dyn.quad([drop.x - 3.4, drop.y + 3.4, drop.z], [drop.x + 3.4, drop.y + 3.4, drop.z],
               [drop.x + 1, drop.y + 1, drop.z], [drop.x - 1, drop.y + 1, drop.z], [0.95, 0.90, 0.80], 0.2);
    }
    for (const p of view.particles || []) {
      const s = p.size || 1.4;
      dyn.box([p.x, p.y, p.z], [s, s, s], p.col, p.emissive || 0);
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
      const shade = view.palette === "night" ? 0.25 : view.palette === "storm" ? 0.45 : 1.05;
      trans.box([cx, cloud.y, cloud.z], [cloud.w, 26, cloud.w * 0.42],
        [shade, shade * 0.94, shade * 0.88], 0.22);
      trans.box([cx + cloud.w * 0.22, cloud.y + 20, cloud.z + 30], [cloud.w * 0.55, 24, cloud.w * 0.3],
        [shade, shade * 0.95, shade * 0.90], 0.22);
    }
    const stormMesh = new MeshBuilder();
    for (const storm of view.storms || []) {
      if (Math.hypot(state.x - storm.x, state.z - storm.z) > 2800) continue;
      stormMesh.cylinder([storm.x, 0, storm.z], storm.radius * 0.72, 780, [0.16, 0.19, 0.26], 18, 0);
      stormMesh.cylinder([storm.x, 0, storm.z], storm.radius * 0.45, 860, [0.11, 0.13, 0.19], 14, 0);
    }
    if (view.rain > 0) {
      const rainRand = seededRandom((view.time * 24) | 0);
      for (let i = 0; i < 220; i++) {
        const x = state.x + (rainRand() - 0.5) * 260;
        const y = state.y + (rainRand() - 0.3) * 130;
        const z = state.z + (rainRand() - 0.5) * 260;
        trans.box([x, y, z], [0.14, 7, 0.14], [0.75, 0.85, 0.95], 0.5);
      }
    }
    const transData = new Float32Array(trans.data);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    // Storm columns first, very translucent so terrain stays readable.
    const stormData = new Float32Array(stormMesh.data);
    gl.uniform1f(scene.uniforms.uAlpha, 0.16);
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
