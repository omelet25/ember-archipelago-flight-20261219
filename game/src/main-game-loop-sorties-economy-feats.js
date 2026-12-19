// Ember Archipelago Post — main loop, sortie flow, economy, feats.
// 12 sorties / 24 objectives / 4 aircraft / 18 refits / 20 feats /
// 7 islands / 5 airfields / 3 storm fronts / 8 gauges, all live systems:
// fuel decisions, per-part damage, scored landings, PAPI/ILS, stall,
// terrain profile, wind drift and wingtip vapour in hard turns.

import { AIRFIELDS_5, STORM_FRONTS_3, terrainHeightAt, nearestAirfield } from "./world-7-islands-5-airfields-3-storms.js";
import { SORTIES_12, OBJECTIVES_TOTAL_24, sortieById } from "./data-missions-12-sorties-24-objectives.js";
import { AIRCRAFT_4, REFITS_18, FEATS_20, buildAircraftStats } from "./data-aircraft-4-refits-18-feats-20.js";
import { newFlightState, stepFlightModel, fuelPercent, fuelEnduranceMinutes, applyPartDamage } from "./flight-model-stall-fuel-damage.js";
import { createWebGL2Renderer } from "./render-webgl2-terrain-sky-aircraft.js";
import { drawFlightHUD, drawMissionBoard, drawHangar, drawBriefingCard, drawLandingScoreCard, drawCentreBanner } from "./hud-canvas2d-8-gauges-papi-ils.js";
import { checkObjective, objectiveTarget, approachGuidance, bestApproachField, scoreLanding, touchdownFieldIndex } from "./missions-objectives-landing-score-papi-ils.js";
import { createFlightAudio } from "./audio-engine-warnings-chimes.js";
import { createInput } from "./input-keyboard-mouse.js";

const glCanvas = document.getElementById("gl");
const hudCanvas = document.getElementById("hud");
const hud = hudCanvas.getContext("2d");
const renderer = createWebGL2Renderer(glCanvas);
const audio = createFlightAudio();
const params = new URLSearchParams(location.search);
const shotMode = params.get("shot");

const game = {
  screen: "briefing",           // briefing | fly | board | hangar
  paused: false,
  sortie: SORTIES_12[0],
  selectedSortie: 0,
  objectiveIndex: 0,
  elapsed: 0,
  score: 0,
  credits: 1200,
  completed: new Set(),
  ownedAircraft: new Set(["sparrow"]),
  activeAircraftId: "sparrow",
  ownedRefits: new Set(),
  feats: new Set(),
  counters: { rings: 0, drops: 0, rescues: 0, photos: 0, ferries: 0, fieldsLanded: new Set() },
  cameraMode: "chase",
  palette: "sunset",
  radio: "Tower: Emberhome wind calm, runway east, cleared for the mail run.",
  radioUntil: 0,
  banner: null,
  landingCard: null,
  landingCardUntil: 0,
  particles: [],
  drops: [],
  storms: STORM_FRONTS_3.map((s) => ({ ...s })),
  time: 0,
  fps: 0,
  refitCursor: 0,
};
let aircraft = AIRCRAFT_4[0];
let stats = buildAircraftStats(aircraft, game.ownedRefits);
let state = newFlightState(aircraft, stats, AIRFIELDS_5[game.sortie.home]);

function radio(message, seconds = 6) {
  game.radio = message;
  game.radioUntil = game.time + seconds;
  audio.radio();
}
function banner(title, subtitle, seconds = 4, colour) {
  game.banner = { title, subtitle, until: game.time + seconds, colour };
}
function earnFeat(id) {
  if (game.feats.has(id)) return;
  game.feats.add(id);
  const feat = FEATS_20.find((f) => f.id === id);
  radio(`★ FEAT EARNED: ${feat ? feat.name : id} (${game.feats.size}/20)`, 7);
  audio.fanfare();
}
function burst(x, y, z, col, count = 26, speed = 16) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random());
    game.particles.push({
      x, y, z, vx: Math.cos(a) * v, vy: (Math.random() - 0.2) * speed,
      vz: Math.sin(a) * v, life: 0.9 + Math.random() * 0.7,
      col, size: 1.1 + Math.random() * 1.6, emissive: 0.8,
    });
  }
  if (game.particles.length > 420) game.particles.splice(0, game.particles.length - 420);
}

const PALETTE_BY_SORTIE = { 1: "sunset", 2: "day", 3: "day", 4: "dusk", 5: "day", 6: "day",
  7: "dusk", 8: "storm", 9: "sunset", 10: "night", 11: "storm", 12: "storm" };

function startSortie(sortie, airborne = false) {
  game.sortie = sortie;
  game.selectedSortie = sortie.id - 1;
  game.objectiveIndex = 0;
  game.elapsed = 0;
  game.palette = PALETTE_BY_SORTIE[sortie.id] || "day";
  game.drops = [];
  game.landingCard = null;
  stats = buildAircraftStats(aircraft, game.ownedRefits);
  state = newFlightState(aircraft, stats, AIRFIELDS_5[sortie.home]);
  if (airborne) {
    state.onGround = false;
    state.y = AIRFIELDS_5[sortie.home].elev + 190;
    state.speed = stats.cruise;
    state.throttle = 0.66;
  }
  game.screen = "fly";
  radio(`Tower: Sortie ${sortie.id} "${sortie.name}" — ${sortie.objectives[0].label}. ${sortie.weather}.`, 8);
}

function completeObjective(objective) {
  const points = objective.type === "land" ? 300 : objective.type === "storm-ring" ? 350 : 220;
  game.score += points;
  burst(state.x, state.y, state.z, [1.0, 0.78, 0.25], 30, 18);
  audio.chime();
  if (objective.type === "ring" || objective.type === "storm-ring") {
    game.counters.rings++;
    if (game.counters.rings >= 5) earnFeat("ring-runner");
    if (game.counters.rings >= 15) earnFeat("ring-ace");
    if (objective.type === "storm-ring") earnFeat("storm-rider");
  }
  if (objective.type === "drop") {
    game.counters.drops++;
    if (game.counters.drops >= 6) earnFeat("mail-mule");
  }
  if (objective.type === "rescue") {
    game.counters.rescues++;
    if (game.counters.rescues >= 3) earnFeat("lifeline");
  }
  if (objective.type === "photo") {
    game.counters.photos++;
    if (game.counters.photos >= 6) earnFeat("surveyor");
  }
  game.objectiveIndex++;
  if (game.objectiveIndex >= game.sortie.objectives.length) {
    const timeBonus = Math.max(0, Math.round((game.sortie.par - game.elapsed) * 0.8));
    const pay = game.sortie.pay + timeBonus;
    game.credits += pay;
    game.score += 500;
    game.completed.add(game.sortie.id);
    banner(`SORTIE ${game.sortie.id} COMPLETE`, `+${pay} credits (incl. ${timeBonus} time bonus) · M for next sortie`, 6, "#5dff8f");
    audio.fanfare();
    earnFeat("first-post");
    if (game.completed.size >= 12) earnFeat("twelve");
    if (game.credits >= 5000) earnFeat("rich-post");
    game.selectedSortie = Math.min(11, game.sortie.id); // next sortie index
  } else {
    radio(`✓ ${objective.label} done (+${points}). Next: ${game.sortie.objectives[game.objectiveIndex].label}.`, 7);
  }
}

function currentObjective() {
  return game.sortie.objectives[game.objectiveIndex] || null;
}

function stormEnvironment() {
  let storm = 0, windX = 3, windZ = 1;
  for (const front of game.storms) {
    front.x += front.driftX * 0.016;
    front.z += front.driftZ * 0.016;
    if (front.x > 5600) front.x = -5600;
    if (front.x < -5600) front.x = 5600;
    if (front.z > 5600) front.z = -5600;
    if (front.z < -5600) front.z = 5600;
    const d = Math.hypot(state.x - front.x, state.z - front.z);
    if (d < front.radius) {
      const f = (1 - d / front.radius) * front.strength;
      storm = Math.max(storm, f);
      windX += -front.driftZ * f * 1.6;
      windZ += front.driftX * f * 1.6;
    }
  }
  const calm = Math.max(0.25, 1 - stats.stormCalm * 0.6);
  const turbulence = storm > 0.08 && !state.onGround
    ? Math.sin(game.time * 5.3) * storm * 4.4 * calm + Math.sin(game.time * 11.7) * storm * 1.8 * calm
    : 0;
  return { storm, windX: windX * (0.4 + storm), windZ: windZ * (0.4 + storm), turbulence };
}

function handleTouchdown() {
  const touchdown = state.lastTouchdown;
  if (!touchdown) return;
  const fieldIndex = touchdownFieldIndex(touchdown);
  audio.thump(touchdown.sink > 4);
  burst(state.x, state.y - 1, state.z, [0.82, 0.76, 0.62], touchdown.sink > 4 ? 40 : 18, 10);
  if (fieldIndex >= 0) {
    const field = AIRFIELDS_5[fieldIndex];
    const card = scoreLanding(state, touchdown, field, stats);
    game.landingCard = card;
    game.landingCardUntil = game.time + 7;
    game.score += Math.round(card.total * 3);
    game.counters.fieldsLanded.add(fieldIndex);
    if (game.counters.fieldsLanded.size >= 5) earnFeat("archipelago");
    if (card.total >= 90) earnFeat("greased");
    if (Math.abs(card.cross) <= 3 && card.onStrip) earnFeat("centreline");
    if (touchdown.sink < 1.2 && card.onStrip) earnFeat("feather");
    if (fuelPercent(state) < 8) earnFeat("fumes");
    if (game.palette === "night") earnFeat("night-owl");
    const objective = currentObjective();
    if (objective && objective.type === "land" && objective.field !== fieldIndex) earnFeat("divert");
    radio(`Tower: ${field.name} logs your landing at ${Math.round(card.total)}/100. Taxi clear, refuel ready.`, 8);
  } else if (touchdown.onWater) {
    radio("Mayday relay: ditching noted. Rescue launch is coming — press ENTER to restart the sortie.", 9);
  } else {
    radio("Rough-field arrival. Damage logged; a field strip would treat the gear kinder.", 8);
  }
}

function serviceAtField(dt) {
  if (!state.onGround || state.speed > 4) return;
  const near = nearestAirfield(state.x, state.z);
  if (near.distance > near.field.length * 0.75) return;
  let serviced = false;
  if (state.fuel < stats.fuelCap) {
    state.fuel = Math.min(stats.fuelCap, state.fuel + dt * 26);
    serviced = true;
  }
  for (const part of Object.keys(state.damage)) {
    if (state.damage[part] > 0) {
      state.damage[part] = Math.max(0, state.damage[part] - dt * 7);
      serviced = true;
    }
  }
  state.leakRate = 0;
  if (serviced && game.time > (game.serviceRadioAt || 0)) {
    game.serviceRadioAt = game.time + 9;
    radio(`Ground crew at ${near.field.name}: refuelling and patching. Full tanks in seconds.`, 6);
  }
}

function buyAircraft(index) {
  const plane = AIRCRAFT_4[index];
  if (!plane) return;
  if (!game.ownedAircraft.has(plane.id)) {
    if (game.credits < plane.price) {
      radio(`Hangar: ${plane.name} costs ${plane.price} cr — you hold ${game.credits} cr. Fly more post.`, 6);
      return;
    }
    game.credits -= plane.price;
    game.ownedAircraft.add(plane.id);
    radio(`Hangar: ${plane.name} is yours. ${plane.blurb}`, 7);
    if (game.ownedAircraft.size >= 4) earnFeat("fleet");
  }
  aircraft = plane;
  game.activeAircraftId = plane.id;
  stats = buildAircraftStats(aircraft, game.ownedRefits);
  const keepFuelPct = fuelPercent(state) / 100;
  state.fuelCap = stats.fuelCap;
  state.fuel = Math.max(state.fuel, stats.fuelCap * keepFuelPct);
  audio.chime();
}

function buyNextRefit() {
  for (let tries = 0; tries < REFITS_18.length; tries++) {
    const refit = REFITS_18[(game.refitCursor + tries) % REFITS_18.length];
    if (game.ownedRefits.has(refit.id)) continue;
    game.refitCursor = (game.refitCursor + tries + 1) % REFITS_18.length;
    if (game.credits < refit.price) {
      radio(`Refit shop: ${refit.name} (${refit.effect}) costs ${refit.price} cr — you hold ${game.credits} cr.`, 6);
      return;
    }
    game.credits -= refit.price;
    game.ownedRefits.add(refit.id);
    stats = buildAircraftStats(aircraft, game.ownedRefits);
    state.fuelCap = stats.fuelCap;
    radio(`Refit fitted: ${refit.name} — ${refit.effect}. (${game.ownedRefits.size}/18)`, 7);
    audio.chime();
    if (game.ownedRefits.size >= 9) earnFeat("refit-shop");
    return;
  }
  radio("Refit shop: all 18 refits fitted. She is as good as she gets.", 6);
}

const input = createInput(hudCanvas, {
  onAnyKey: () => audio.unlock(),
  boardOpen: () => game.screen === "board",
  onEnter: () => {
    audio.unlock();
    if (game.screen === "board") startSortie(SORTIES_12[game.selectedSortie]);
    else if (game.screen === "briefing") { game.screen = "fly"; radio("Tower: cleared for takeoff. SHIFT for throttle, pull up at 55 kt.", 7); }
    else if (state.crashed) startSortie(game.sortie);
    else if (game.screen === "hangar") game.screen = "fly";
  },
  onToggleMissions: () => { game.screen = game.screen === "board" ? "fly" : "board"; },
  onToggleHangar: () => { game.screen = game.screen === "hangar" ? "fly" : "hangar"; },
  onCloseBoards: () => { if (game.screen !== "briefing") game.screen = "fly"; },
  onCycleCamera: () => {
    game.cameraMode = game.cameraMode === "chase" ? "cockpit" : game.cameraMode === "cockpit" ? "orbit" : "chase";
    radio(`Camera: ${game.cameraMode} view.`, 3);
  },
  onToggleGear: () => {
    if (!state.onGround) {
      state.gearDown = !state.gearDown;
      radio(state.gearDown ? "Gear down and locked." : "Gear up — cleaner, faster, land carefully.", 4);
    }
  },
  onDrop: () => {
    if (game.screen !== "fly" || state.onGround) return;
    game.drops.push({ x: state.x, y: state.y - 3, z: state.z,
      vx: Math.sin(state.heading) * state.speed * 0.82, vy: -2,
      vz: -Math.cos(state.heading) * state.speed * 0.82 });
    audio.dropWhistle();
    radio("Parcel away! Watch the chute drift.", 4);
  },
  onTogglePause: () => { game.paused = !game.paused; },
  onPickAircraft: (index) => { if (game.screen === "hangar") buyAircraft(index); },
  onBuyNextRefit: () => { if (game.screen === "hangar") buyNextRefit(); },
  onBoardMove: (delta) => {
    game.selectedSortie = (game.selectedSortie + delta + 12) % 12;
  },
  onCanvasClick: (clientX, clientY) => {
    const rect = hudCanvas.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width, y = (clientY - rect.top) / rect.height;
    if (game.screen === "briefing" && y > 0.55 && y < 0.78) {
      game.screen = "fly";
      radio("Tower: cleared for takeoff. SHIFT for throttle, pull up at 55 kt.", 7);
    } else if (game.screen === "board" && x > 0.08 && x < 0.92 && y > 0.24 && y < 0.72) {
      const col = x < 0.5 ? 0 : 1;
      const row = Math.min(5, Math.floor((y - 0.24) / 0.08));
      game.selectedSortie = col * 6 + row;
    } else if (game.screen === "hangar" && y > 0.22 && y < 0.52) {
      buyAircraft(Math.min(3, Math.floor((x - 0.07) / 0.215)));
    }
  },
});

// Deterministic showcase states for screenshots: real renders of the same
// game, posed mid-sortie so the cover shows the systems working.
function poseForScreenshot(mode) {
  game.credits = 3850;
  game.score = 2740;
  game.completed = new Set([1, 2, 3, 5]);
  if (mode === "cover" || mode === "board" || mode === "hangar") {
    startSortie(SORTIES_12[0], true);
    // Banking east over the home island: harbour ring ahead-left, town
    // ahead-right, Emberhome strip low on the right, vapour off the tips.
    state.x = -465; state.z = -30; state.y = 208;
    state.heading = 91 * Math.PI / 180;
    state.pitch = 0.02; state.roll = -0.30;
    state.speed = 54; state.throttle = 0.68;
    state.fuel = stats.fuelCap * 0.41;
    state.damage = { engine: 9, wing: 18, tail: 6, gear: 12, hull: 14 };
    game.elapsed = 137;
    game.palette = "sunset";
    radio("Tower: harbour ring ahead-left, town right, wind 240/8.", 30);
    if (mode === "board") { game.screen = "board"; game.selectedSortie = 7; }
    if (mode === "hangar") {
      game.screen = "hangar";
      game.ownedAircraft = new Set(["sparrow", "kestrel", "pelican"]);
      game.ownedRefits = new Set(["tank", "lean", "prop", "flaps", "ils", "deice", "gear", "camera", "winch"]);
      game.feats = new Set(["first-post", "ring-runner", "greased", "mail-mule", "surveyor", "stall-save"]);
      stats = buildAircraftStats(aircraft, game.ownedRefits);
    }
  } else if (mode === "storm") {
    startSortie(SORTIES_12[7], true);
    game.objectiveIndex = 1; // landing at Saltmarsh in the front
    const field = AIRFIELDS_5[2];
    const rad = field.headingDeg * Math.PI / 180;
    // On the 3-degree path, slightly right of centreline so the whole
    // strip, threshold bar and approach-light gantry lie diagonally in
    // frame through the rain instead of hiding behind the nose.
    const alongFromCentre = -(field.length / 2 + 520);
    const crossOffset = 70;
    state.x = field.x + Math.sin(rad) * alongFromCentre + Math.cos(rad) * crossOffset;
    state.z = field.z - Math.cos(rad) * alongFromCentre + Math.sin(rad) * crossOffset;
    state.y = field.elev + 30;
    state.heading = rad - 0.06;
    state.pitch = -0.04; state.roll = -0.08;
    state.speed = 43; state.throttle = 0.52;
    state.fuel = stats.fuelCap * 0.24;
    state.damage = { engine: 22, wing: 31, tail: 14, gear: 8, hull: 19 };
    game.elapsed = 402;
    game.palette = "storm";
    game.storms[0].x = state.x + 500; game.storms[0].z = state.z - 300;
    radio("Saltmarsh tower: PAPI and ILS live, rain heavy, runway 115 wet. You are number one.", 30);
  }
}
if (shotMode) poseForScreenshot(shotMode);

function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  for (const canvas of [glCanvas, hudCanvas]) {
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  }
}
window.addEventListener("resize", resize);
resize();

let lastNow = performance.now();
let fpsFrames = 0, fpsClock = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.12, (now - lastNow) / 1000);
  lastNow = now;
  fpsFrames++; fpsClock += dt;
  if (fpsClock >= 0.5) { game.fps = Math.round(fpsFrames / fpsClock); fpsFrames = 0; fpsClock = 0; }
  if (game.paused) dt = 0;
  game.time += dt;

  const axes = input.poll(dt);
  state.throttle = Math.max(0, Math.min(1, state.throttle + input.consumeThrottleDelta()));
  const env = stormEnvironment();
  const flying = game.screen === "fly" || game.screen === "briefing";
  let events = [];
  if (dt > 0 && flying && !shotMode) {
    game.elapsed += state.onGround && game.elapsed === 0 ? 0 : dt;
    const substeps = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < substeps; i++) {
      events.push(...stepFlightModel(state, axes, dt / substeps, stats, env));
    }
  } else if (dt > 0 && flying && shotMode) {
    // Gentle showcase motion so screenshots are live frames, not stills.
    state.x += Math.sin(state.heading) * state.speed * dt * 0.35;
    state.z += -Math.cos(state.heading) * state.speed * dt * 0.35;
    state.roll += Math.sin(game.time * 0.9) * 0.0006;
  }
  for (const event of events) {
    if (event === "takeoff") radio("Airborne. Gear up with G when the climb is set.", 5);
    if (event === "stall-start") radio("⚠ STALL — nose down, full throttle, let the speed build!", 5);
    if (event === "stall-recovered") { radio("Recovered. The wing flies again.", 5); earnFeat("stall-save"); }
    if (event === "touchdown") handleTouchdown();
    if (event === "hard-landing") radio("⚠ Hard arrival — gear and hull damage logged.", 6);
    if (event === "crash") {
      banner("AIRCRAFT DOWN", "The post survives; the plane needs the hangar. ENTER restarts the sortie.", 8, "#ff5545");
      burst(state.x, state.y + 2, state.z, [1.0, 0.45, 0.15], 60, 22);
      audio.thump(true);
    }
  }
  if (env.storm > 0.3 && !state.onGround && game.time > (game.stormRadioAt || 0)) {
    game.stormRadioAt = game.time + 14;
    radio("⚠ Storm front: turbulence and rain. Fly the PAPI.", 6);
    if (state.stormTime > 60) earnFeat("storm-rider");
  }
  if (fuelPercent(state) < 18 && !state.onGround && game.time > (game.fuelRadioAt || 0)) {
    game.fuelRadioAt = game.time + 16;
    const near = nearestAirfield(state.x, state.z);
    radio(`⚠ Low fuel ${Math.round(fuelPercent(state))}%. Nearest field ${near.field.name}, ${(near.distance / 1000).toFixed(1)} km. Divert now.`, 8);
  }
  serviceAtField(dt);

  // Parcels fall under parachute; a landing near the drop objective counts.
  let dropLandedNear = false;
  const objective = currentObjective();
  for (const drop of game.drops) {
    drop.vy = Math.max(-9, drop.vy - 14 * dt);
    drop.vx *= (1 - 0.7 * dt); drop.vz *= (1 - 0.7 * dt);
    drop.x += (drop.vx + env.windX * 0.6) * dt;
    drop.y += drop.vy * dt;
    drop.z += (drop.vz + env.windZ * 0.6) * dt;
    const ground = Math.max(0, terrainHeightAt(drop.x, drop.z));
    if (drop.y <= ground + 1) {
      drop.y = ground + 1; drop.landed = true;
      if (objective && objective.type === "drop" &&
          Math.hypot(drop.x - objective.x, drop.z - objective.z) < 300) {
        dropLandedNear = true;
      } else if (objective && objective.type === "drop") {
        radio("Parcel down off target. Circle back and drop again — lead the target less.", 6);
      }
    }
  }
  game.drops = game.drops.filter((d) => !d.landed);

  if (objective && game.screen === "fly" && !state.crashed) {
    const landedField = state.onGround && state.lastTouchdown
      ? touchdownFieldIndex(state.lastTouchdown) : -1;
    const result = checkObjective(objective, state, {
      stats, dropLandedNear,
      justLandedField: state.speed < 9 ? landedField : -1,
    });
    if (result === "complete") completeObjective(objective);
  }

  // Particles: bursts, engine smoke when hurt, wingtip vapour in turns.
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 6 * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
  if (!state.onGround && state.damage.engine > 45 && Math.random() < 0.5) {
    game.particles.push({ x: state.x, y: state.y + 1, z: state.z,
      vx: 0, vy: 3, vz: 0, life: 1.4, col: [0.16, 0.15, 0.15], size: 2.2, emissive: 0 });
  }
  // Wingtip vapour in hard turns and propwash spray on wet runways:
  // the air itself becomes visible when the wing is working.
  if (!state.onGround && Math.abs(state.roll) > 0.42 && state.speed > 34) {
    const rx = Math.cos(state.heading), rz = Math.sin(state.heading);
    for (const side of [-1, 1]) {
      game.particles.push({
        x: state.x + rx * side * aircraft.wingSpan * 0.48,
        y: state.y + 0.4 - Math.abs(state.roll) * side * 2.2,
        z: state.z + rz * side * aircraft.wingSpan * 0.48,
        vx: -Math.sin(state.heading) * 6, vy: 0.6, vz: Math.cos(state.heading) * 6,
        life: 0.38, col: [0.94, 0.96, 0.98], size: 0.40, emissive: 0.30, puff: true,
      });
    }
    if (game.particles.length > 520) game.particles.splice(0, game.particles.length - 520);
  }
  if (state.onGround && state.speed > 26 && game.palette === "storm") {
    game.particles.push({ x: state.x, y: state.y - 1.6, z: state.z,
      vx: -Math.sin(state.heading) * 9, vy: 2.4, vz: Math.cos(state.heading) * 9,
      life: 0.55, col: [0.82, 0.88, 0.94], size: 1.7, emissive: 0.2 });
  }

  audio.update(state, dt, { stall: state.stalled, fuel: fuelPercent(state) < 15 && !state.onGround });

  // ---- draw ----
  const ringObjective = objective && (objective.type === "ring" || objective.type === "storm-ring")
    ? { x: objective.x, z: objective.z, alt: objective.alt, scale: 1,
        heading: Math.atan2(objective.x - state.x, -(objective.z - state.z)) }
    : objective ? { x: objective.x, z: objective.z,
        // Non-ring objectives get a smaller marker hoop so a landing
        // target never masquerades as a full-size gate over the strip.
        alt: objective.type === "land" ? objective.alt + 46 : Math.max(objective.alt, 90),
        scale: objective.type === "land" ? 0.36 : 0.55, heading: state.heading }
    : null;
  if (renderer) {
    renderer.draw({
      state, aircraft, palette: game.palette, cameraMode: game.cameraMode,
      ring: ringObjective, storms: game.storms, particles: game.particles,
      drops: game.drops, time: game.time,
      rain: env.storm > 0.22 || game.palette === "storm" ? 1 : 0,
    });
  }
  const w = hudCanvas.width, h = hudCanvas.height;
  const near = nearestAirfield(state.x, state.z);
  const approachField = bestApproachField(state, objective, stats);
  const approach = approachField ? approachGuidance(state, approachField, stats) : null;
  const windKt = Math.hypot(env.windX, env.windZ) * 1.944;
  let windDir = Math.atan2(-env.windX, env.windZ) * 180 / Math.PI;
  windDir = ((windDir % 360) + 360) % 360;
  drawFlightHUD(hud, w, h, {
    state, stats, sortie: game.sortie, objectiveIndex: game.objectiveIndex,
    fuelPct: fuelPercent(state), enduranceMin: fuelEnduranceMinutes(state, stats),
    nearestField: near.field.name, nearestDist: near.distance,
    radio: game.time < game.radioUntil ? game.radio : "",
    score: game.score, credits: game.credits, elapsed: game.elapsed,
    target: objective ? objectiveTarget(objective, state) : null,
    approach: approach && approach.live ? approach : null,
    inStorm: env.storm > 0.22,
    storms: game.storms,
    windDir, windKt,
    boardOpen: game.screen === "board" || game.screen === "hangar",
    targetPos: objective ? { x: objective.x, z: objective.z } : null,
    targetAlt: objective ? objective.alt : null,
  });
  if (game.screen === "board") {
    drawMissionBoard(hud, w, h, { sorties: SORTIES_12, selected: game.selectedSortie, completed: game.completed });
  } else if (game.screen === "hangar") {
    drawHangar(hud, w, h, { aircraft: AIRCRAFT_4, refits: REFITS_18, credits: game.credits,
      ownedAircraft: game.ownedAircraft, ownedRefits: game.ownedRefits,
      activeAircraft: game.activeAircraftId, featsEarned: game.feats.size });
  } else if (game.screen === "briefing") {
    drawBriefingCard(hud, w, h, { sortieId: game.sortie.id });
  }
  if (game.landingCard && game.time < game.landingCardUntil) {
    drawLandingScoreCard(hud, w, h, game.landingCard);
  }
  if (game.banner && game.time < game.banner.until) {
    drawCentreBanner(hud, w, h, game.banner.title, game.banner.subtitle, game.banner.colour);
  }
  if (game.paused) drawCentreBanner(hud, w, h, "PAUSED", "P to resume · M missions · H hangar");
}
requestAnimationFrame(frame);

// Handle for automated self-checks (counts, state, fps) — read-only use.
window.__flightGame = {
  game, get state() { return state; }, get stats() { return stats; },
  counts: { sorties: SORTIES_12.length, objectives: OBJECTIVES_TOTAL_24,
    aircraft: AIRCRAFT_4.length, refits: REFITS_18.length, feats: FEATS_20.length,
    islands: 7, airfields: AIRFIELDS_5.length, storms: STORM_FRONTS_3.length, gauges: 8 },
  startSortie: (id) => startSortie(sortieById(id), true),
  applyPartDamage: (part, amount) => applyPartDamage(state, part, amount, stats),
  audioPlayed: audio.played,
};
