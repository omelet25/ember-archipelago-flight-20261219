// Flight model: lift/stall, throttle discipline, fuel burn, per-part
// damage (engine, wing, tail, gear, hull) and ground handling. Arcade in
// numbers, honest in consequences: slow + nose-high stalls, heavy throttle
// burns fuel, hard arrivals bend specific parts. The approach regime is
// tuned so a stabilised final at approach throttle holds its speed, the
// flare answers promptly, and ground effect cushions the last metres
// instead of the speed bleeding away into a heavy sink.

import { terrainHeightAt } from "./world-7-islands-5-airfields-3-storms.js";

export const DAMAGE_PARTS = ["engine", "wing", "tail", "gear", "hull"];

export function newFlightState(aircraft, stats, field) {
  const rad = field.headingDeg * Math.PI / 180;
  return {
    x: field.x - Math.sin(rad) * field.length * 0.36,
    y: field.elev + 2.2,
    z: field.z + Math.cos(rad) * field.length * 0.36,
    heading: rad, pitch: 0, roll: 0, speed: 0, vspeed: 0, throttle: 0,
    fuel: stats.fuelCap, fuelCap: stats.fuelCap,
    damage: { engine: 0, wing: 0, tail: 0, gear: 0, hull: 0 },
    gearDown: true, onGround: true, stalled: false, stallTime: 0,
    airborneTime: 0, distanceFlown: 0, stormTime: 0, leakRate: 0,
    lastTouchdown: null, crashed: false, engineOut: false,
    aircraftId: aircraft.id,
  };
}

export function applyPartDamage(state, part, amount, stats) {
  const armour = (stats.armour && stats.armour[part]) || 1;
  state.damage[part] = Math.min(100, state.damage[part] + amount / armour);
  if (part === "hull" && state.damage.hull >= 100) state.crashed = true;
  if (part === "engine" && state.damage.engine > 70 && !stats.leakProof) {
    state.leakRate = Math.max(state.leakRate, 0.35);
  }
  return state.damage[part];
}

export function worstDamagePart(state) {
  let worst = "hull", value = -1;
  for (const part of DAMAGE_PARTS) {
    if (state.damage[part] > value) { value = state.damage[part]; worst = part; }
  }
  return { part: worst, value };
}

// input: {pitch -1..1 (up positive), roll -1..1, throttleDelta, brake bool}
// env: {storm 0..1, windX, windZ, turbulence}
export function stepFlightModel(state, input, dt, stats, env) {
  const events = [];
  if (state.crashed) { state.speed = Math.max(0, state.speed - 30 * dt); return events; }

  const engineHealth = 1 - state.damage.engine / 130;
  const wingHealth = 1 - state.damage.wing / 160;
  const tailHealth = 1 - state.damage.tail / 150;
  state.engineOut = state.fuel <= 0 || state.damage.engine >= 98;
  const thrust = state.engineOut ? 0 : state.throttle * engineHealth;

  // Fuel: burn rises steeply past cruise throttle; leaks add a steady drain.
  if (!state.engineOut && state.throttle > 0.02) {
    const burn = stats.burn * (0.25 + state.throttle * state.throttle * 1.9) * dt;
    state.fuel = Math.max(0, state.fuel - burn);
  }
  if (state.leakRate > 0) state.fuel = Math.max(0, state.fuel - state.leakRate * dt);

  // Speed seeks a throttle/pitch equilibrium; diving gains, climbing bleeds.
  // Gear drag is modest and the pitch bleed gentle, so approach throttle
  // (about 40%) holds approach speed on final instead of decaying to the
  // stall, and the flare does not instantly trade all the speed away.
  const gearDrag = state.gearDown && !state.onGround ? 3.5 : 0;
  const equilibrium = (10 + thrust * (stats.maxSpeed - 10)) - Math.sin(state.pitch) * 24 - gearDrag;
  const accel = (equilibrium - state.speed) * (state.onGround ? 0.55 : 0.30);
  state.speed = Math.max(0, state.speed + accel * dt);
  if (input.brake && state.onGround) {
    state.speed = Math.max(0, state.speed - 14 * stats.brakePower * dt);
  }

  // Control authority grows with airspeed; damage dulls specific axes.
  const authority = Math.min(1.15, state.speed / Math.max(18, stats.cruise * 0.72));
  const stallMargin = state.speed - stats.stallSpeed * (1 + Math.abs(state.roll) * 0.35);
  const wasStalled = state.stalled;
  state.stalled = !state.onGround && stallMargin < 0 && state.pitch > -0.06;
  if (state.stalled) {
    state.stallTime += dt;
    state.stallActive = true;
    state.pitch -= 0.55 * dt;                    // nose drops: recover by diving
    state.roll += Math.sin(state.airborneTime * 7) * 0.35 * dt; // buffet wing-rock
    if (!wasStalled) events.push("stall-start");
  } else if (state.stallActive && stallMargin > 4 && !state.onGround) {
    state.stallActive = false;
    events.push("stall-recovered");
  }

  if (!state.onGround || state.speed > stats.stallSpeed * 0.8) {
    // Extra pitch authority with the gear down: the flare must answer at
    // approach speed even as the wing gets slow.
    const flareBoost = state.gearDown && !state.onGround ? 1.35 : 1;
    state.pitch += input.pitch * 0.62 * authority * flareBoost * tailHealth * dt;
    state.pitch -= state.pitch * 0.22 * dt;      // gentle pitch stability
    state.pitch = Math.max(-0.62, Math.min(0.55, state.pitch));
  }
  const targetRoll = input.roll * 0.95;
  state.roll += (targetRoll - state.roll) * Math.min(1, 3.2 * authority * wingHealth * dt + 0.4 * dt);
  if (!state.onGround) {
    const turn = Math.tan(state.roll) * 9.81 / Math.max(16, state.speed) * stats.turnRate;
    state.heading += turn * dt;
  } else if (state.speed > 2) {
    state.heading += input.roll * 0.35 * dt;     // nose-wheel steering
  }

  // Vertical speed from pitch and lift; stalled or slow means sinking,
  // but the sink builds progressively rather than arriving all at once.
  const liftFactor = Math.min(1.30, 0.25 + (state.speed / stats.cruise) ** 2 * 1.15) * wingHealth;
  let targetV = Math.sin(state.pitch) * state.speed * liftFactor;
  if (state.stalled) targetV = Math.max(-9.5, -6.8 - state.stallTime * 1.0);
  else if (liftFactor < 0.52) targetV -= (0.52 - liftFactor) * 11;
  targetV += env.turbulence || 0;

  const fx = Math.sin(state.heading), fz = -Math.cos(state.heading);
  const groundY = terrainHeightAt(state.x, state.z);
  // Ground effect: inside a wingspan of the surface the cushion of air
  // under the wing checks the sink, so a flared arrival floats the last
  // metres instead of dropping in. It does not save a stalled arrival.
  if (!state.onGround && targetV < 0) {
    const agl = state.y - Math.max(groundY, 0);
    if (agl < 24) {
      const t = Math.max(0, agl) / 24;
      targetV *= state.stalled ? 0.72 + 0.28 * t : 0.45 + 0.55 * t;
    }
  }
  // Prompt vertical response so pitch inputs show in the sink at once.
  state.vspeed += (targetV - state.vspeed) * Math.min(1, 3.4 * dt);
  const gearHeight = state.gearDown ? 2.2 : 1.1;

  if (state.onGround) {
    state.y = groundY + gearHeight;
    state.vspeed = 0;
    state.pitch *= Math.max(0, 1 - 3 * dt);
    const rotateSpeed = stats.stallSpeed + 5;
    if (state.speed > rotateSpeed && input.pitch > 0.25) {
      state.onGround = false;
      state.pitch = 0.16;
      state.vspeed = stats.climb * 0.55;
      events.push("takeoff");
    }
  } else {
    state.airborneTime += dt;
    state.y += state.vspeed * dt;
    if (env.storm > 0.25) state.stormTime += dt;
    const floorY = Math.max(groundY, 0) + gearHeight;
    if (state.y <= floorY) {
      state.y = floorY;
      const sink = -state.vspeed;
      const onWater = groundY < 0.5;
      state.lastTouchdown = {
        sink, speed: state.speed, x: state.x, z: state.z,
        gearDown: state.gearDown, onWater, roll: state.roll,
      };
      events.push("touchdown");
      if (onWater && state.speed > 24) {
        applyPartDamage(state, "hull", 55, stats);
        applyPartDamage(state, "gear", 60, stats);
        events.push("ditching");
      } else if (sink > 7.5 || Math.abs(state.roll) > 0.55) {
        applyPartDamage(state, "gear", sink * 7, stats);
        applyPartDamage(state, "hull", sink * 5, stats);
        applyPartDamage(state, "wing", Math.abs(state.roll) * 55, stats);
        events.push("hard-landing");
      } else if (sink > 3.4) {
        applyPartDamage(state, "gear", sink * 3.2, stats);
        events.push("firm-landing");
      }
      if (!state.gearDown) {
        applyPartDamage(state, "hull", 26, stats);
        applyPartDamage(state, "engine", 18, stats);
        events.push("belly-landing");
      }
      state.onGround = true;
      state.vspeed = 0;
      state.pitch = 0;
      state.roll *= 0.3;
      if (state.damage.hull >= 100) { state.crashed = true; events.push("crash"); }
    }
  }

  state.x += (fx * state.speed + (env.windX || 0)) * dt;
  state.z += (fz * state.speed + (env.windZ || 0)) * dt;
  state.distanceFlown += state.speed * dt;
  // Soft world edge: headwind wall rather than an invisible crash.
  const edge = 6400;
  state.x = Math.max(-edge, Math.min(edge, state.x));
  state.z = Math.max(-edge, Math.min(edge, state.z));
  state.y = Math.min(1600, state.y);
  return events;
}

export function fuelPercent(state) {
  return state.fuelCap > 0 ? (state.fuel / state.fuelCap) * 100 : 0;
}

// Rough endurance at current throttle, for the divert-or-press-on decision.
export function fuelEnduranceMinutes(state, stats) {
  const burn = stats.burn * (0.25 + state.throttle * state.throttle * 1.9) + state.leakRate;
  return burn > 0.001 ? state.fuel / burn / 60 : 999;
}
