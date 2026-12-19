// Ember Archipelago world data: 7 islands, 5 airfields, 3 storm fronts.
// Height field is analytic fBm over island bumps, shared by the WebGL2
// terrain mesh and by flight physics, so what you see is what you hit.
// Airfield shelves and cleared approach funnels are graded into the same
// height field, keeping every final approach obstacle-free.

export const WORLD = {
  name: "Ember Archipelago",
  extent: 6200,          // metres from centre to map edge
  seaLevel: 0,
  sunAzimuth: 0.85,      // radians, late-afternoon light for the cover look
  volumeLine: "12 SORTIES · 24 OBJECTIVES · 4 AIRCRAFT · 18 REFITS · 20 FEATS · 7 ISLANDS · 5 AIRFIELDS · 3 STORMS · 8 GAUGES",
};

export const ISLANDS_7 = [
  { name: "Emberhome",   x: 0,     z: 0,     radius: 1550, peak: 250, hue: 0.32 },
  { name: "Gullrest",    x: -3300, z: -2700, radius: 1120, peak: 205, hue: 0.36 },
  { name: "Saltmarsh",   x: 3500,  z: -2900, radius: 1240, peak: 150, hue: 0.28 },
  { name: "Pinecrest",   x: -3700, z: 2500,  radius: 1320, peak: 345, hue: 0.40 },
  { name: "Lantern Cay", x: 900,   z: 3700,  radius: 920,  peak: 125, hue: 0.30 },
  { name: "Widow Peak",  x: 4300,  z: 1900,  radius: 1020, peak: 430, hue: 0.24 },
  { name: "Far Shoal",   x: -900,  z: -4700, radius: 820,  peak: 95,  hue: 0.34 },
];

// headingDeg: runway direction of travel for a normal landing (0 = north).
export const AIRFIELDS_5 = [
  { name: "Emberhome Field", island: 0, x: -150,  z: 620,   headingDeg: 90,  length: 980, width: 46, elev: 26 },
  { name: "Gullrest Strip",  island: 1, x: -3300, z: -2250, headingDeg: 35,  length: 760, width: 38, elev: 34 },
  { name: "Saltmarsh Field", island: 2, x: 3350,  z: -2550, headingDeg: 115, length: 860, width: 42, elev: 20 },
  { name: "Pinecrest Strip", island: 3, x: -3550, z: 2850,  headingDeg: 160, length: 700, width: 36, elev: 58 },
  { name: "Lantern Field",   island: 4, x: 900,   z: 3350,  headingDeg: 75,  length: 820, width: 40, elev: 22 },
];

export const STORM_FRONTS_3 = [
  { name: "Front Kestrel", x: 2100,  z: -900,  radius: 1150, driftX: -14, driftZ: 6,  strength: 0.8 },
  { name: "Front Mackerel", x: -2100, z: 900,  radius: 950,  driftX: 10,  driftZ: -8, strength: 0.65 },
  { name: "Front Widow",   x: 3900,  z: 900,   radius: 1050, driftX: -8,  driftZ: 12, strength: 1.0 },
];

export const LANDMARKS = [
  { name: "Ember Lighthouse", x: 1050, z: -780, kind: "lighthouse" },
  { name: "Gullrest Harbour", x: -2750, z: -3100, kind: "harbour" },
  { name: "Salt Pans", x: 3950, z: -3200, kind: "pans" },
  { name: "Pinecrest Sawmill", x: -4150, z: 2050, kind: "mill" },
  { name: "Lantern Shrine", x: 1250, z: 4050, kind: "shrine" },
  { name: "Widow Beacon", x: 4300, z: 1900, kind: "beacon" },
  { name: "Far Shoal Wreck", x: -900, z: -4700, kind: "wreck" },
  { name: "Emberhome Town", x: 420, z: 240, kind: "town" },
];

// Deterministic value noise so terrain, physics and screenshots agree.
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function smoothNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
export function fbmHeightNoise(x, z) {
  let sum = 0, amp = 0.55, freq = 1 / 900;
  for (let octave = 0; octave < 4; octave++) {
    sum += amp * smoothNoise(x * freq + octave * 17.3, z * freq - octave * 9.1);
    amp *= 0.5; freq *= 2.05;
  }
  return sum; // roughly 0..1.03
}

export function terrainHeightAt(x, z) {
  let h = -26 + fbmHeightNoise(x, z) * 14; // seabed
  for (const isle of ISLANDS_7) {
    const dx = x - isle.x, dz = z - isle.z;
    const d = Math.sqrt(dx * dx + dz * dz) / isle.radius;
    if (d < 1.35) {
      const dome = Math.max(0, 1 - d * d);
      const rugged = 0.45 + fbmHeightNoise(x * 1.7 + isle.x, z * 1.7) * 0.95;
      h = Math.max(h, -18 + dome * dome * isle.peak * rugged + dome * 26);
    }
  }
  // Flatten a shelf around each airfield so runways sit on real ground.
  for (const field of AIRFIELDS_5) {
    const dx = x - field.x, dz = z - field.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const shelf = field.length * 0.72;
    if (d < shelf) {
      const t = Math.min(1, Math.max(0, (d - field.length * 0.42) / (shelf - field.length * 0.42)));
      const blend = t * t * (3 - 2 * t);
      h = field.elev * (1 - blend) + h * blend;
    }
    // Cleared approach funnel: terrain on the extended centreline before
    // the threshold is graded below the 3-degree glidepath, the way real
    // fields clear obstacles, so the strip stays visible on final in
    // rain and the PAPI path is flyable without a hill in the way.
    const rad = field.headingDeg * Math.PI / 180;
    const fx = Math.sin(rad), fz = -Math.cos(rad);
    const rx = Math.cos(rad), rz = Math.sin(rad);
    const along = dx * fx + dz * fz + field.length / 2; // 0 at threshold
    const cross = dx * rx + dz * rz;
    if (along > -1500 && along < 60 && Math.abs(cross) < 340) {
      const ceiling = field.elev + Math.max(0, -along) * 0.038 + Math.abs(cross) * 0.10;
      if (h > ceiling) {
        const t = Math.min(1, Math.max(0, (Math.abs(cross) - 130) / 210));
        const blend = t * t * (3 - 2 * t);
        h = ceiling * (1 - blend) + h * blend;
      }
    }
  }
  return h;
}

export function nearestAirfield(x, z) {
  let best = AIRFIELDS_5[0], bestD = Infinity;
  for (const field of AIRFIELDS_5) {
    const d = Math.hypot(x - field.x, z - field.z);
    if (d < bestD) { bestD = d; best = field; }
  }
  return { field: best, distance: bestD };
}

// Runway-local coordinates: along = metres past threshold, cross = metres
// right of centreline, for landing scoring and PAPI/ILS guidance.
export function runwayLocal(field, x, z) {
  const rad = field.headingDeg * Math.PI / 180;
  const fx = Math.sin(rad), fz = -Math.cos(rad);       // landing direction
  const rx = Math.cos(rad), rz = Math.sin(rad);        // right of centreline
  const dx = x - (field.x - fx * field.length / 2);
  const dz = z - (field.z - fz * field.length / 2);
  return { along: dx * fx + dz * fz, cross: dx * rx + dz * rz, fx, fz };
}
