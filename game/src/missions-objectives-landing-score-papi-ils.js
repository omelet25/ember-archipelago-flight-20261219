// Sortie logic: objective completion for rings, drops, rescues, photos,
// beacons and scored landings; PAPI/ILS approach guidance; landing score
// from sink rate, centreline, speed and touchdown zone. Ring completion
// radius matches the visible double hoop (88 m outer, 68 m inner).

import { AIRFIELDS_5, runwayLocal, nearestAirfield } from "./world-7-islands-5-airfields-3-storms.js";

export function objectiveTarget(objective, state) {
  const dx = objective.x - state.x, dz = objective.z - state.z;
  const distance = Math.hypot(dx, dz, objective.alt - state.y);
  let bearing = Math.atan2(dx, -dz) * 180 / Math.PI;
  bearing = ((bearing % 360) + 360) % 360;
  return { label: objective.label, distance, bearing, dx, dz };
}

// Returns "complete" when the current objective is satisfied this frame.
// ctx: {dropped:bool, stats, justLanded:fieldIndex|-1, landedField}
export function checkObjective(objective, state, ctx) {
  const horizontal = Math.hypot(objective.x - state.x, objective.z - state.z);
  const vertical = Math.abs(objective.alt - state.y);
  switch (objective.type) {
    case "ring":
    case "storm-ring":
      // Matches the visible gate: outer hoop radius 88 m, inner hoop 68 m.
      return horizontal < 76 && vertical < 76 ? "complete" : null;
    case "beacon":
      return horizontal < 150 && state.y < objective.alt + 130 ? "complete" : null;
    case "photo":
      return horizontal < ctx.stats.photoRadius && vertical < 130 &&
             Math.abs(state.roll) < 0.35 ? "complete" : null;
    case "rescue":
      return horizontal < ctx.stats.rescueRadius && state.y < objective.alt + 75 &&
             state.speed < 38 ? "complete" : null;
    case "drop":
      return ctx.dropLandedNear ? "complete" : null;
    case "land":
      return ctx.justLandedField === objective.field && state.speed < 9 ? "complete" : null;
    default:
      return null;
  }
}

// PAPI: 4 lamps, white count from glidepath angle vs the 3-degree path.
// ILS: localiser/glideslope deviations normalised to -1..1 for the needles.
export function approachGuidance(state, field, stats) {
  const local = runwayLocal(field, state.x, state.z);
  const distanceToThreshold = Math.max(1, -local.along);
  const heightAbove = state.y - field.elev;
  const glideAngle = Math.atan2(heightAbove, distanceToThreshold) * 180 / Math.PI;
  let papi = 2;
  if (glideAngle > 3.5) papi = 4;
  else if (glideAngle > 3.15) papi = 3;
  else if (glideAngle > 2.85) papi = 2;
  else if (glideAngle > 2.5) papi = 1;
  else papi = 0;
  const range = Math.hypot(local.along, local.cross);
  const live = range < stats.ilsRange && local.along < 250 && !state.onGround;
  return {
    live, papi, field: field.name,
    loc: Math.max(-1, Math.min(1, -local.cross / 130)),
    glide: Math.max(-1, Math.min(1, (3.0 - glideAngle) / 1.6)),
    glideAngle, cross: local.cross, along: local.along,
  };
}

export function bestApproachField(state, objective, stats) {
  if (objective && objective.type === "land" && objective.field >= 0) {
    return AIRFIELDS_5[objective.field];
  }
  const near = nearestAirfield(state.x, state.z);
  return near.distance < stats.ilsRange ? near.field : null;
}

export function scoreLanding(state, touchdown, field, stats) {
  const local = runwayLocal(field, touchdown.x, touchdown.z);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const sinkScore = clamp01(1 - Math.max(0, touchdown.sink - 0.7) / 5.5) * 100;
  const centreScore = clamp01(1 - Math.abs(local.cross) / (field.width * 0.62)) * 100;
  const idealKt = (stats.stallSpeed + 9) * 1.944;
  const speedKt = touchdown.speed * 1.944;
  const speedScore = clamp01(1 - Math.abs(speedKt - idealKt) / 42) * 100;
  const zoneScore = local.along < 0 ? 12
    : clamp01(1 - Math.max(0, local.along - 420) / 650) * 100;
  const onStrip = Math.abs(local.cross) < field.width / 2 + 6 &&
                  local.along > -40 && local.along < field.length;
  let total = sinkScore * 0.34 + centreScore * 0.26 + speedScore * 0.22 + zoneScore * 0.18;
  if (!touchdown.gearDown) total *= 0.45;
  if (!onStrip) total *= 0.55;
  if (touchdown.onWater) total = Math.min(total, 18);
  const note = touchdown.onWater ? "Ditched! The Pelican floats, briefly."
    : !touchdown.gearDown ? "Belly landing — gear checks are free, hulls are not."
    : !onStrip ? "Off the strip: the field crew sends a tractor and a bill."
    : total >= 90 ? "Passengers applaud. The mail is unruffled."
    : total >= 72 ? "A tidy arrival, logged with pride."
    : total >= 50 ? "Firm, but everyone walks away with the post."
    : "The undercarriage files a formal complaint.";
  return {
    field: field.name, sink: touchdown.sink, cross: local.cross,
    along: local.along, speedKt, sinkScore, centreScore, speedScore,
    zoneScore, total, onStrip, note,
  };
}

// Which field (if any) contains this touchdown point?
export function touchdownFieldIndex(touchdown) {
  for (let i = 0; i < AIRFIELDS_5.length; i++) {
    const field = AIRFIELDS_5[i];
    const local = runwayLocal(field, touchdown.x, touchdown.z);
    if (Math.abs(local.cross) < field.width / 2 + 14 &&
        local.along > -260 && local.along < field.length + 30) return i;
  }
  return -1;
}
