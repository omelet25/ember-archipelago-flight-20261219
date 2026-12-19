// Canvas2D cockpit layer: 8 lit gauges, heading/speed/altitude tapes with
// trend and stall bugs, pitch ladder, terrain-profile strip, mission
// checklist with progress and ETA, fuel + per-part damage decision panel
// with wind/OAT/QNH, PAPI lights, ILS needles, warnings and the permanent
// volume strip. Text is sized to stay readable at 768x480. Full-screen
// boards replace the side panels instead of stacking translucently on
// top of them, so nothing bleeds through the mission board or hangar.

import { ISLANDS_7, AIRFIELDS_5, terrainHeightAt } from "./world-7-islands-5-airfields-3-storms.js";

export const VOLUME_STRIP =
  "12 SORTIES · 24 OBJECTIVES · 4 AIRCRAFT · 18 REFITS · 20 FEATS · 7 ISLANDS · 5 AIRFIELDS · 3 STORMS · 8 GAUGES";

const INK = "#eaf6ff", AMBER = "#ffb43a", CYAN = "#53e0ff", GREEN = "#5dff8f";
const RED = "#ff5545", PANEL = "rgba(6,18,32,0.78)", EDGE = "rgba(120,200,255,0.55)";

function panel(ctx, x, y, w, h, title, fill = PANEL) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
  if (title) {
    ctx.fillStyle = AMBER; ctx.font = "800 15px system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.fillText(title, x + 12, y + 22);
  }
}
function text(ctx, str, x, y, size, colour = INK, align = "left", weight = 700) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
}
export function headingDeg(state) {
  let d = state.heading * 180 / Math.PI;
  return ((d % 360) + 360) % 360;
}
const pad3 = (n) => String(Math.round(n)).padStart(3, "0");

function drawHeadingTape(ctx, w, state, view = {}) {
  const cx = w / 2, y = 14, tw = Math.min(560, w * 0.46);
  panel(ctx, cx - tw / 2, y, tw, 58);
  const hdg = headingDeg(state);
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - tw / 2 + 6, y + 4, tw - 12, 34); ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const value = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = cx + (value - hdg + (value - hdg > 180 ? -360 : value - hdg < -180 ? 360 : 0)) * 4.4;
    const major = value % 30 === 0;
    ctx.strokeStyle = major ? INK : "rgba(234,246,255,0.45)";
    ctx.lineWidth = major ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, y + 32); ctx.lineTo(x, y + (major ? 22 : 27)); ctx.stroke();
    if (major) {
      const label = value === 0 ? "N" : value === 90 ? "E" : value === 180 ? "S" : value === 270 ? "W" : String(value / 10);
      text(ctx, label, x, y + 19, 15, value % 90 === 0 ? AMBER : INK, "center", 800);
    }
  }
  // Target bearing bug (amber diamond) and wind bug (cyan tick) ride the
  // tape, so the turn to the objective and the drift are visible at once.
  const bugX = (bearing) => {
    let rel = ((bearing - hdg + 540) % 360) - 180;
    return cx + Math.max(-tw / 2 + 14, Math.min(tw / 2 - 14, rel * 4.4));
  };
  if (view.target) {
    const bx = bugX(view.target.bearing);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(bx, y + 6); ctx.lineTo(bx + 8, y + 15); ctx.lineTo(bx, y + 24); ctx.lineTo(bx - 8, y + 15);
    ctx.closePath(); ctx.fill();
  }
  if (view.windDir !== undefined) {
    const wx = bugX(view.windDir);
    ctx.strokeStyle = CYAN; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(wx, y + 4); ctx.lineTo(wx, y + 16); ctx.stroke();
    ctx.fillStyle = CYAN;
    ctx.beginPath(); ctx.moveTo(wx, y + 20); ctx.lineTo(wx - 5, y + 12); ctx.lineTo(wx + 5, y + 12); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.moveTo(cx - 9, y + 34); ctx.lineTo(cx + 9, y + 34); ctx.lineTo(cx, y + 46); ctx.fill();
  text(ctx, `HDG ${pad3(hdg)}°`, cx, y + 56, 21, AMBER, "center", 900);
}

function drawTape(ctx, x, y, h, value, step, label, unit, colour, bugValue = null, trend = 0) {
  panel(ctx, x, y, 86, h);
  const cy = y + h / 2;
  const scale = h / (step * 7);
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 4, y + 30, 78, h - 66); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let d = -4; d <= 4; d++) {
    const v = base + d * step;
    const yy = cy - (v - value) * scale;
    ctx.strokeStyle = "rgba(234,246,255,0.5)"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 52, yy); ctx.lineTo(x + 66, yy); ctx.stroke();
    text(ctx, String(Math.round(v)), x + 48, yy + 6, 16, INK, "right", 700);
  }
  // Red stall bug on the speed tape / green field-elevation bug on altitude.
  if (bugValue !== null) {
    const by = cy - (bugValue - value) * scale;
    ctx.fillStyle = label === "SPEED" ? RED : GREEN;
    ctx.beginPath();
    ctx.moveTo(x + 70, by); ctx.lineTo(x + 82, by - 7); ctx.lineTo(x + 82, by + 7);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(x + 66, by - 1.6, 16, 3.2);
  }
  // Trend arrow: where the value is heading in the next few seconds.
  if (Math.abs(trend) > step * 0.08) {
    const dir = trend > 0 ? -1 : 1;
    const len = Math.min(h * 0.30, Math.abs(trend) * scale * 2.2);
    ctx.strokeStyle = trend > 0 ? GREEN : RED; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(x + 76, cy); ctx.lineTo(x + 76, cy + dir * len); ctx.stroke();
    ctx.fillStyle = trend > 0 ? GREEN : RED;
    ctx.beginPath();
    ctx.moveTo(x + 76, cy + dir * (len + 8));
    ctx.lineTo(x + 69, cy + dir * len); ctx.lineTo(x + 83, cy + dir * len);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = "rgba(255,180,58,0.92)";
  ctx.beginPath(); ctx.roundRect(x + 6, cy - 17, 74, 34, 6); ctx.fill();
  text(ctx, String(Math.round(value)), x + 43, cy + 8, 24, "#101820", "center", 900);
  text(ctx, label, x + 43, y + 20, 15, colour, "center", 900);
  text(ctx, unit, x + 43, y + h - 10, 13, colour, "center", 800);
}

function gauge(ctx, cx, cy, r, label, drawFace) {
  ctx.fillStyle = "#0a1626";
  ctx.strokeStyle = "rgba(160,215,255,0.75)"; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "rgba(255,180,58,0.35)"; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(cx, cy, r - 5, 0, Math.PI * 2); ctx.stroke();
  drawFace(cx, cy, r);
  text(ctx, label, cx, cy + r - 7, Math.max(11, r * 0.30), AMBER, "center", 900);
}
function needle(ctx, cx, cy, r, angle, colour = "#ffd76a") {
  ctx.strokeStyle = colour; ctx.lineWidth = 3.4; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(angle) * r * 0.18, cy - Math.sin(angle) * r * 0.18);
  ctx.lineTo(cx + Math.cos(angle) * r * 0.78, cy + Math.sin(angle) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(cx, cy, 4.2, 0, Math.PI * 2); ctx.fill();
}
function ticks(ctx, cx, cy, r, count, from, to, labels = null) {
  for (let i = 0; i <= count; i++) {
    const a = from + (to - from) * i / count;
    const major = i % 2 === 0;
    ctx.strokeStyle = major ? INK : "rgba(234,246,255,0.45)";
    ctx.lineWidth = major ? 2.2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
    if (labels && labels[i] !== undefined) {
      text(ctx, labels[i], cx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64 + 5, 12, INK, "center", 800);
    }
  }
}

// view: {state, stats, sortie, objectiveIndex, objective, fuelPct,
//        enduranceMin, nearestField, nearestDist, radio, score, credits,
//        elapsed, approach:{papi, loc, glide, field} | null, warnings[],
//        windDir, windKt, boardOpen}
export function drawFlightHUD(ctx, w, h, view) {
  const s = view.state, stats = view.stats;
  const speedKt = s.speed * 1.944, altFt = s.y * 3.281;
  ctx.clearRect(0, 0, w, h);

  drawHeadingTape(ctx, w, s, view);
  drawTape(ctx, 14, h * 0.30, h * 0.34, speedKt, 20, "SPEED", "KT", CYAN,
    stats.stallSpeed * 1.944, (s.throttle * stats.maxSpeed - s.speed) * 1.944 * 0.35);
  drawTape(ctx, w - 100, h * 0.30, h * 0.34, altFt, 200, "ALTITUDE", "FT", GREEN,
    null, s.vspeed * 3.281 * 2.4);
  // When a full-screen board is open it owns the middle of the screen:
  // side panels, chart and ILS step aside instead of bleeding through.
  if (view.boardOpen) {
    drawInstrumentPanel(ctx, w, h, view);
    ctx.fillStyle = "rgba(4,12,22,0.88)";
    ctx.fillRect(0, h - 30, w, 30);
    text(ctx, VOLUME_STRIP, w / 2, h - 9, Math.min(19, w / 62), AMBER, "center", 900);
    return;
  }

  // Mission checklist, top-left.
  const mw = Math.min(360, w * 0.30);
  panel(ctx, 14, 14, mw, 200, `SORTIE ${view.sortie.id}/12 · ${view.sortie.name.toUpperCase()}`);
  view.sortie.objectives.forEach((obj, i) => {
    const y = 66 + i * 34;
    const done = i < view.objectiveIndex, active = i === view.objectiveIndex;
    ctx.strokeStyle = done ? GREEN : active ? AMBER : "rgba(234,246,255,0.5)";
    ctx.lineWidth = 2;
    ctx.strokeRect(28, y - 15, 17, 17);
    if (done) {
      ctx.strokeStyle = GREEN; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(30, y - 7); ctx.lineTo(35, y - 1); ctx.lineTo(44, y - 14); ctx.stroke();
    }
    text(ctx, obj.label, 54, y, 16.5, done ? GREEN : active ? "#ffffff" : "rgba(234,246,255,0.72)", "left", active ? 900 : 700);
  });
  text(ctx, `WEATHER ${view.sortie.weather} · ${view.sortie.objectives.map((o) => o.type.toUpperCase()).join(" → ")}`,
    28, 130, 13.5, "rgba(234,246,255,0.78)", "left", 800);
  const mm = String(Math.floor(view.elapsed / 60)).padStart(2, "0");
  const ss = String(Math.floor(view.elapsed % 60)).padStart(2, "0");
  text(ctx, `PAY ${view.sortie.pay} cr · PAR ${Math.floor(view.sortie.par / 60)}:${String(view.sortie.par % 60).padStart(2, "0")} · TIME ${mm}:${ss}`,
    28, 152, 15, CYAN, "left", 800);
  text(ctx, `SCORE ${view.score} · CREDITS ${view.credits}`, 28, 172, 15, AMBER, "left", 800);
  // Sortie progress bar plus distance/ETA to the live objective.
  const progress = Math.min(1, view.objectiveIndex / view.sortie.objectives.length);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(28, 182, mw - 42, 8);
  ctx.fillStyle = GREEN;
  ctx.fillRect(28, 182, (mw - 42) * progress, 8);
  if (view.target) {
    const eta = s.speed > 8 ? view.target.distance / s.speed : 0;
    text(ctx, `NEXT ${(view.target.distance / 1000).toFixed(2)} km · ETA ${Math.floor(eta / 60)}:${String(Math.floor(eta % 60)).padStart(2, "0")}`,
      28, 206, 14.5, "#ffe9b8", "left", 900);
  }

  // Fuel / damage / decision panel, top-right.
  const pw = Math.min(348, w * 0.29), px = w - pw - 14;
  panel(ctx, px, 14, pw, 224, "FUEL · DAMAGE · DECISION");
  const fuelPct = view.fuelPct;
  text(ctx, `FUEL ${Math.round(fuelPct)}%`, px + 14, 62, 21, fuelPct < 18 ? RED : fuelPct < 35 ? AMBER : GREEN, "left", 900);
  text(ctx, `${Math.round(s.fuel)} L · ${view.enduranceMin >= 99 ? "--" : Math.round(view.enduranceMin)} MIN`, px + pw - 14, 62, 16, INK, "right", 800);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(px + 14, 70, pw - 28, 13);
  ctx.fillStyle = fuelPct < 18 ? RED : fuelPct < 35 ? AMBER : GREEN;
  ctx.fillRect(px + 14, 70, (pw - 28) * Math.max(0, Math.min(1, fuelPct / 100)), 13);
  const parts = [["ENGINE", s.damage.engine], ["WING", s.damage.wing], ["TAIL", s.damage.tail],
                 ["GEAR", s.damage.gear], ["HULL", s.damage.hull]];
  parts.forEach(([name, dmg], i) => {
    const y = 104 + i * 19;
    text(ctx, name, px + 14, y, 13.5, INK, "left", 800);
    ctx.fillStyle = "rgba(255,255,255,0.13)";
    ctx.fillRect(px + 86, y - 11, pw - 150, 10);
    ctx.fillStyle = dmg > 60 ? RED : dmg > 28 ? AMBER : GREEN;
    ctx.fillRect(px + 86, y - 11, (pw - 150) * Math.min(1, dmg / 100), 10);
    ctx.strokeStyle = "rgba(6,18,32,0.85)"; ctx.lineWidth = 1.6;
    for (const tickAt of [0.25, 0.5, 0.75]) {
      const tx = px + 86 + (pw - 150) * tickAt;
      ctx.beginPath(); ctx.moveTo(tx, y - 11); ctx.lineTo(tx, y - 1); ctx.stroke();
    }
    text(ctx, `${Math.round(dmg)}%`, px + pw - 14, y, 13.5, dmg > 28 ? AMBER : INK, "right", 800);
  });
  const divert = fuelPct < 30 || Math.max(...parts.map((p) => p[1])) > 55;
  text(ctx, divert ? `⚠ DIVERT: ${view.nearestField} ${(view.nearestDist / 1000).toFixed(1)} km`
                   : `PRESS ON · alt field ${(view.nearestDist / 1000).toFixed(1)} km`,
    px + 14, 200, 16, divert ? RED : GREEN, "left", 900);
  // Wind, outside air temperature, altimeter setting and grid reference:
  // the small print a real panel carries, and the drift the pilot feels.
  const oat = Math.round(17 - s.y * 0.0065);
  const gridE = String(Math.max(0, Math.round((s.x + 6200) / 100))).padStart(3, "0");
  const gridN = String(Math.max(0, Math.round((6200 - s.z) / 100))).padStart(3, "0");
  text(ctx, `WIND ${pad3(view.windDir || 0)}/${Math.round(view.windKt || 0)}kt OAT ${oat}° QNH 1013 GRID ${gridE}E${gridN}N`,
    px + 14, 224, 13, CYAN, "left", 800);

  // Radio line under the heading tape.
  if (view.radio) {
    const rw = Math.min(528, w * 0.42);
    panel(ctx, w / 2 - rw / 2, 80, rw, 34);
    text(ctx, `📻 ${view.radio}`, w / 2, 102, 14.5, "#ffe9b8", "center", 800);
  }

  // Centre flight-path marker, pitch ladder and target bracket.
  const cx = w / 2, cy = h * 0.44;
  const pitchDeg = s.pitch * 180 / Math.PI;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-s.roll * 0.6);
  for (const ladderDeg of [-10, -5, 5, 10]) {
    const ly = (pitchDeg - ladderDeg) * 7.5;
    if (Math.abs(ly) > 110) continue;
    ctx.strokeStyle = "rgba(93,255,143,0.72)"; ctx.lineWidth = 2.2;
    ctx.setLineDash(ladderDeg < 0 ? [9, 7] : []);
    ctx.beginPath();
    ctx.moveTo(-96, ly); ctx.lineTo(-48, ly);
    ctx.moveTo(48, ly); ctx.lineTo(96, ly);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, String(Math.abs(ladderDeg)), -108, ly + 5, 13, "rgba(93,255,143,0.9)", "center", 800);
    text(ctx, String(Math.abs(ladderDeg)), 108, ly + 5, 13, "rgba(93,255,143,0.9)", "center", 800);
  }
  ctx.restore();
  const gLoad = 1 / Math.max(0.35, Math.cos(s.roll));
  text(ctx, `${gLoad.toFixed(1)}G`, cx - 142, cy + 6, 15, CYAN, "center", 900);
  text(ctx, s.stalled ? "STALL" : `VS ${s.vspeed >= 0 ? "+" : ""}${Math.round(s.vspeed * 197)}`,
    cx + 148, cy + 6, 15, s.stalled ? RED : CYAN, "center", 900);
  ctx.strokeStyle = GREEN; ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 12, cy); ctx.moveTo(cx + 12, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy + 12);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.stroke();
  if (view.target) {
    const t = view.target;
    text(ctx, `◆ ${t.label} · ${(t.distance / 1000).toFixed(2)} km · ${pad3(t.bearing)}°`,
      cx, cy + 52, 19, AMBER, "center", 900);
    const rel = ((t.bearing - headingDeg(s) + 540) % 360) - 180;
    const ax = cx + Math.max(-190, Math.min(190, rel * 3.2));
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(ax, cy + 66); ctx.lineTo(ax - 9, cy + 82); ctx.lineTo(ax + 9, cy + 82);
    ctx.fill();
  }

  // PAPI + ILS when an approach is live.
  if (view.approach) {
    const ax = w - 250, ay = h - 342;
    panel(ctx, ax, ay, 236, 92, `ILS · ${view.approach.field.toUpperCase()}`);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i < view.approach.papi ? "#ffffff" : RED;
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.beginPath(); ctx.arc(ax + 34 + i * 34, ay + 48, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    text(ctx, "PAPI", ax + 176, ay + 54, 15, AMBER, "left", 900);
    // Localiser / glideslope needles.
    const nx = ax + 62, ny = ay + 76;
    ctx.strokeStyle = "rgba(234,246,255,0.6)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(nx - 44, ny); ctx.lineTo(nx + 44, ny); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(nx, ny - 13); ctx.lineTo(nx, ny + 13); ctx.stroke();
    ctx.fillStyle = CYAN;
    ctx.beginPath(); ctx.arc(nx + Math.max(-42, Math.min(42, view.approach.loc * 42)), ny, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = GREEN;
    ctx.beginPath(); ctx.arc(nx, ny + Math.max(-12, Math.min(12, view.approach.glide * 12)), 5, 0, Math.PI * 2); ctx.fill();
    text(ctx, "LOC/GS", ax + 128, ay + 82, 13, CYAN, "left", 800);
  }

  drawTerrainProfile(ctx, w, h, view);
  drawChartMap(ctx, w, h, view);
  drawInstrumentPanel(ctx, w, h, view);
  // Volume strip: the whole game's scope, always on screen.
  ctx.fillStyle = "rgba(4,12,22,0.88)";
  ctx.fillRect(0, h - 30, w, 30);
  text(ctx, VOLUME_STRIP, w / 2, h - 9, Math.min(19, w / 62), AMBER, "center", 900);
}

// Vertical situation strip: terrain profile for the next 2.5 km along the
// current heading, aircraft altitude line and target altitude marker.
// Red where the ground rises to within 60 m of the flight path.
function drawTerrainProfile(ctx, w, h, view) {
  if (w < 900) return;
  const s = view.state;
  const pw = 204, ph = 88, px = 112, py = h - 374 - ph - 8;
  panel(ctx, px, py, pw, ph, "TERRAIN 2.5 KM");
  const plotX = px + 8, plotY = py + 30, plotW = pw - 16, plotH = ph - 40;
  ctx.fillStyle = "rgba(10,34,58,0.9)";
  ctx.fillRect(plotX, plotY, plotW, plotH);
  const fx = Math.sin(s.heading), fz = -Math.cos(s.heading);
  const topAlt = Math.max(300, s.y * 1.28);
  const altToY = (alt) => plotY + plotH - Math.max(0, Math.min(1, alt / topAlt)) * plotH;
  const samples = 42;
  ctx.beginPath();
  ctx.moveTo(plotX, plotY + plotH);
  let danger = false;
  for (let i = 0; i <= samples; i++) {
    const dist = i / samples * 2500;
    const ground = Math.max(0, terrainHeightAt(s.x + fx * dist, s.z + fz * dist));
    if (ground > s.y - 60 && dist > 120) danger = true;
    ctx.lineTo(plotX + i / samples * plotW, altToY(ground));
  }
  ctx.lineTo(plotX + plotW, plotY + plotH);
  ctx.closePath();
  ctx.fillStyle = danger ? "rgba(150,72,40,0.95)" : "rgba(63,125,58,0.95)";
  ctx.fill();
  ctx.strokeStyle = danger ? RED : GREEN; ctx.lineWidth = 1.8;
  ctx.stroke();
  // Sea level and own-altitude lines, aircraft wedge at the left edge.
  ctx.strokeStyle = "rgba(83,224,255,0.55)"; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(plotX, altToY(0)); ctx.lineTo(plotX + plotW, altToY(0)); ctx.stroke();
  ctx.strokeStyle = AMBER; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(plotX, altToY(s.y)); ctx.lineTo(plotX + plotW, altToY(s.y)); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffd76a";
  ctx.beginPath();
  ctx.moveTo(plotX + 13, altToY(s.y));
  ctx.lineTo(plotX + 2, altToY(s.y) - 5);
  ctx.lineTo(plotX + 2, altToY(s.y) + 5);
  ctx.closePath(); ctx.fill();
  if (view.targetPos) {
    const tDist = Math.hypot(view.targetPos.x - s.x, view.targetPos.z - s.z);
    if (tDist < 2500) {
      const tx = plotX + tDist / 2500 * plotW;
      ctx.strokeStyle = AMBER; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(tx, altToY(view.targetAlt || s.y), 5, 0, Math.PI * 2); ctx.stroke();
    }
  }
  text(ctx, danger ? "⚠ LOW" : `${Math.round(s.y * 3.281)} FT`, px + pw - 10, py + 20, 12.5,
    danger ? RED : GREEN, "right", 900);
}

function drawInstrumentPanel(ctx, w, h, view) {
  const s = view.state, stats = view.stats;
  const panelH = Math.min(196, h * 0.26), py = h - 30 - panelH;
  ctx.fillStyle = "rgba(8,16,28,0.92)";
  ctx.strokeStyle = EDGE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(w * 0.06, py, w * 0.88, panelH, 16); ctx.fill(); ctx.stroke();
  // Wood-and-brass trim line, like a flown panel rather than a drawn one.
  ctx.strokeStyle = "rgba(255,180,58,0.55)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(w * 0.06 + 14, py + 10); ctx.lineTo(w * 0.94 - 14, py + 10); ctx.stroke();
  // Corner screws and the maker's placard.
  for (const [sx, sy] of [[w * 0.06 + 16, py + 22], [w * 0.94 - 16, py + 22],
                          [w * 0.06 + 16, py + panelH - 16], [w * 0.94 - 16, py + panelH - 16]]) {
    ctx.fillStyle = "#8fa8bc";
    ctx.beginPath(); ctx.arc(sx, sy, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#33424f"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(sx - 3.4, sy); ctx.lineTo(sx + 3.4, sy); ctx.stroke();
  }
  text(ctx, view.inStorm ? "EMBER POST · PANEL 8 · ⚠ FRONT" : "EMBER POST · PANEL 8 · VFR",
    w * 0.06 + 30, py + 27, 12, "rgba(255,180,58,0.85)", "left", 900);

  const r = Math.min(56, panelH * 0.34);
  const gy = py + panelH * 0.52;
  const startX = w * 0.13, gap = w * 0.085;
  const speedKt = s.speed * 1.944, altFt = s.y * 3.281, hdg = headingDeg(s);

  gauge(ctx, startX, gy, r, "ASI kt", (x, y, rr) => {
    // Green operating arc and red stall arc painted on the dial.
    ctx.strokeStyle = GREEN; ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, rr * 0.88, Math.PI * 0.75 + (stats.stallSpeed * 1.944 / 200) * Math.PI * 1.5,
      Math.PI * 0.75 + 0.82 * Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = RED;
    ctx.beginPath();
    ctx.arc(x, y, rr * 0.88, Math.PI * 0.75,
      Math.PI * 0.75 + (stats.stallSpeed * 1.944 / 200) * Math.PI * 1.5);
    ctx.stroke();
    ticks(ctx, x, y, rr, 10, Math.PI * 0.75, Math.PI * 2.25, ["0", "", "40", "", "80", "", "120", "", "160", "", "200"]);
    needle(ctx, x, y, rr, Math.PI * 0.75 + Math.min(1, speedKt / 200) * Math.PI * 1.5);
    text(ctx, String(Math.round(speedKt)), x, y + rr * 0.42, 17, CYAN, "center", 900);
  });
  gauge(ctx, startX + gap, gy, r, "ATTITUDE", (x, y, rr) => {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, rr - 6, 0, Math.PI * 2); ctx.clip();
    ctx.translate(x, y); ctx.rotate(-s.roll);
    const pitchPx = s.pitch * rr * 1.5;
    ctx.fillStyle = "#2e7fc4"; ctx.fillRect(-rr, -rr + pitchPx, rr * 2, rr);
    ctx.fillStyle = "#7a5230"; ctx.fillRect(-rr, pitchPx, rr * 2, rr);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-rr, pitchPx); ctx.lineTo(rr, pitchPx); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(x - rr * 0.55, y); ctx.lineTo(x - rr * 0.16, y); ctx.lineTo(x, y + 6);
    ctx.lineTo(x + rr * 0.16, y); ctx.lineTo(x + rr * 0.55, y);
    ctx.stroke();
  });
  gauge(ctx, startX + gap * 2, gy, r, "ALT ft", (x, y, rr) => {
    ticks(ctx, x, y, rr, 10, -Math.PI / 2, Math.PI * 1.5, ["0", "", "2", "", "4", "", "6", "", "8", "", ""]);
    needle(ctx, x, y, rr, -Math.PI / 2 + (altFt % 1000) / 1000 * Math.PI * 2);
    needle(ctx, x, y, rr * 0.62, -Math.PI / 2 + (altFt % 10000) / 10000 * Math.PI * 2, CYAN);
    text(ctx, String(Math.round(altFt)), x, y + rr * 0.46, 15, GREEN, "center", 900);
  });
  gauge(ctx, startX + gap * 3, gy, r, "TURN", (x, y, rr) => {
    ticks(ctx, x, y, rr, 6, Math.PI * 1.08, Math.PI * 1.92);
    const bank = Math.max(-1, Math.min(1, s.roll / 0.9));
    needle(ctx, x, y, rr, Math.PI * 1.5 + bank * 0.62);
    ctx.fillStyle = s.gearDown ? GREEN : RED;
    ctx.beginPath(); ctx.arc(x, y + rr * 0.48, 6, 0, Math.PI * 2); ctx.fill();
    text(ctx, s.gearDown ? "GEAR ▼" : "GEAR ▲", x, y + rr * 0.78, 11.5, s.gearDown ? GREEN : RED, "center", 900);
  });
  gauge(ctx, startX + gap * 4, gy, r, "HDG °", (x, y, rr) => {
    ticks(ctx, x, y, rr, 12, -Math.PI / 2, Math.PI * 1.5, ["N", "", "", "E", "", "", "S", "", "", "W", "", "", ""]);
    needle(ctx, x, y, rr, -Math.PI / 2 + hdg * Math.PI / 180, AMBER);
    text(ctx, pad3(hdg), x, y + rr * 0.48, 16, AMBER, "center", 900);
  });
  gauge(ctx, startX + gap * 5, gy, r, "VSI", (x, y, rr) => {
    ticks(ctx, x, y, rr, 8, Math.PI * 0.8, Math.PI * 2.2, ["-2", "", "-1", "", "0", "", "1", "", "2"]);
    const v = Math.max(-1, Math.min(1, s.vspeed / 11));
    needle(ctx, x, y, rr, Math.PI * 1.5 + v * Math.PI * 0.7, s.vspeed < -4 ? RED : GREEN);
    text(ctx, `${s.vspeed >= 0 ? "+" : ""}${Math.round(s.vspeed * 197)}`, x, y + rr * 0.48, 13, INK, "center", 800);
  });
  gauge(ctx, startX + gap * 6, gy, r, "RPM", (x, y, rr) => {
    ticks(ctx, x, y, rr, 8, Math.PI * 0.75, Math.PI * 2.25, ["0", "", "1", "", "2", "", "3", "", ""]);
    const rpm = s.engineOut ? 0 : 0.18 + s.throttle * 0.82;
    needle(ctx, x, y, rr, Math.PI * 0.75 + rpm * Math.PI * 1.5, s.engineOut ? RED : "#ffd76a");
    text(ctx, s.engineOut ? "OUT" : `${Math.round(rpm * 27)}00`, x, y + rr * 0.46, 14, s.engineOut ? RED : INK, "center", 900);
  });
  gauge(ctx, startX + gap * 7, gy, r, "FUEL", (x, y, rr) => {
    ticks(ctx, x, y, rr, 4, Math.PI * 0.8, Math.PI * 2.2, ["E", "1/4", "1/2", "3/4", "F"]);
    const f = Math.max(0, Math.min(1, view.fuelPct / 100));
    needle(ctx, x, y, rr, Math.PI * 0.8 + f * Math.PI * 1.4, f < 0.18 ? RED : GREEN);
    text(ctx, `${Math.round(view.fuelPct)}%`, x, y + rr * 0.48, 16, f < 0.18 ? RED : GREEN, "center", 900);
  });

  // Switch row under the gauges: magnetos, pitot/carb heat, lights, pump,
  // flaps, trim and radio, each with its toggle thrown or parked.
  const switches = [["MAG", true], ["PITOT", view.inStorm], ["CARB", false],
    ["LIGHTS", true], ["PUMP", view.fuelPct < 35], ["FLAPS", s.gearDown],
    ["TRIM", true], ["RADIO", true]];
  switches.forEach(([name, on], i) => {
    const sx = startX - r + i * gap;
    const sy = py + panelH - 34;
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    ctx.strokeStyle = "rgba(160,215,255,0.35)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(sx, sy, gap - 14, 26, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = on ? GREEN : "rgba(234,246,255,0.35)";
    ctx.beginPath(); ctx.arc(sx + 13, sy + 13, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sx + 13, sy + 13);
    ctx.lineTo(sx + 13 + (on ? 6 : -6), sy + (on ? 5 : 21));
    ctx.stroke();
    text(ctx, name, sx + 24, sy + 17.5, 10.5, on ? INK : "rgba(234,246,255,0.55)", "left", 900);
  });

  // Throttle quadrant + warning lamps on the panel's right end.
  const tx = startX + gap * 7 + r + 34, tw2 = w * 0.94 - tx - 18;
  text(ctx, "THROTTLE", tx + tw2 / 2, py + 34, 14, AMBER, "center", 900);
  ctx.fillStyle = "rgba(255,255,255,0.13)";
  ctx.fillRect(tx, py + 44, tw2, 18);
  ctx.fillStyle = s.throttle > 0.85 ? RED : AMBER;
  ctx.fillRect(tx, py + 44, tw2 * s.throttle, 18);
  text(ctx, `${Math.round(s.throttle * 100)}%`, tx + tw2 / 2, py + 84, 19, INK, "center", 900);
  const lamps = [
    ["STALL", s.stalled, RED], ["FUEL", view.fuelPct < 18, RED],
    ["GEAR", !s.gearDown && s.y < 140, AMBER], ["STORM", view.inStorm, CYAN],
  ];
  lamps.forEach(([name, lit, colour], i) => {
    const lx = tx + (i % 2) * (tw2 / 2), ly = py + 100 + Math.floor(i / 2) * 40;
    ctx.fillStyle = lit ? colour : "rgba(255,255,255,0.10)";
    ctx.beginPath(); ctx.roundRect(lx + 3, ly, tw2 / 2 - 6, 32, 6); ctx.fill();
    text(ctx, name, lx + tw2 / 4, ly + 22, 15, lit ? "#101820" : "rgba(234,246,255,0.45)", "center", 900);
  });
  void stats;
}

// ---- Full-screen boards (drawn over the live flight view) ----

export function drawMissionBoard(ctx, w, h, view) {
  const bw = Math.min(1060, w * 0.86), bh = Math.min(462, h * 0.60);
  const bx = (w - bw) / 2, by = h * 0.13;
  panel(ctx, bx, by, bw, bh, null, "rgba(6,18,32,0.97)");
  text(ctx, "✈ EMBER ARCHIPELAGO POST — MISSION BOARD", w / 2, by + 40, 27, AMBER, "center", 900);
  text(ctx, "12 SORTIES · 24 OBJECTIVES · 7 ISLANDS · 5 AIRFIELDS · 3 STORM FRONTS · 20 FEATS",
    w / 2, by + 68, 17, CYAN, "center", 900);
  const colW = bw / 2 - 56;
  view.sorties.forEach((sortie, i) => {
    const col = i < 6 ? 0 : 1, row = i % 6;
    const x = bx + 28 + col * (colW + 40), y = by + 102 + row * 54;
    const selected = i === view.selected;
    if (selected) {
      ctx.fillStyle = "rgba(255,180,58,0.20)";
      ctx.strokeStyle = AMBER; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(x - 10, y - 26, colW + 20, 50, 8); ctx.fill(); ctx.stroke();
    }
    const done = view.completed.has(sortie.id);
    text(ctx, `${done ? "✓" : "▸"} ${sortie.id}. ${sortie.name}`, x, y, 18.5,
      done ? GREEN : selected ? "#ffffff" : INK, "left", 900);
    text(ctx, `${sortie.objectives.map((o) => o.type).join(" + ")} · ${sortie.pay} cr · ${sortie.weather}`,
      x + 24, y + 21, 14, "rgba(234,246,255,0.75)", "left", 700);
  });
  const sel = view.sorties[view.selected];
  text(ctx, sel.brief, w / 2, by + bh - 44, 16.5, "#ffe9b8", "center", 800);
  text(ctx, "↑↓ choose · ENTER fly sortie · H hangar · M close board", w / 2, by + bh - 16, 15, CYAN, "center", 800);
}

// Top-down aircraft silhouette for the hangar cards: tapered fuselage,
// swept main wing with trim tips, tailplane, fin flash, canopy, propeller
// arc and wheel spats, drawn in each aircraft's own colours and span.
function drawAircraftIcon(ctx, cx, cy, cardW, plane) {
  const body = `rgb(${plane.body[0] * 255 | 0},${plane.body[1] * 255 | 0},${plane.body[2] * 255 | 0})`;
  const trim = `rgb(${plane.trim[0] * 255 | 0},${plane.trim[1] * 255 | 0},${plane.trim[2] * 255 | 0})`;
  const spanPx = 33 * (plane.wingSpan / 12.5); // half-span, fits the card
  const lenPx = cardW * 0.36;
  ctx.save();
  ctx.translate(cx, cy);
  // Propeller arc at the nose (left).
  ctx.strokeStyle = "rgba(234,246,255,0.55)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(-lenPx - 4, 0, spanPx * 0.34, -1.15, 1.15); ctx.stroke();
  ctx.strokeStyle = "#2a2118"; ctx.lineWidth = 4.5; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-lenPx - 4, -spanPx * 0.34); ctx.lineTo(-lenPx - 4, spanPx * 0.34);
  ctx.stroke();
  // Main wing: swept, tapered, trim tips.
  ctx.fillStyle = body;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-lenPx * 0.28, side * 7);
    ctx.lineTo(-lenPx * 0.02, side * spanPx);
    ctx.lineTo(lenPx * 0.22, side * spanPx);
    ctx.lineTo(lenPx * 0.30, side * 7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = trim;
    ctx.beginPath();
    ctx.moveTo(-lenPx * 0.06, side * spanPx * 0.80);
    ctx.lineTo(-lenPx * 0.02, side * spanPx);
    ctx.lineTo(lenPx * 0.22, side * spanPx);
    ctx.lineTo(lenPx * 0.20, side * spanPx * 0.80);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = body;
  }
  // Tailplane.
  ctx.fillStyle = trim;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(lenPx * 0.72, side * 4);
    ctx.lineTo(lenPx * 0.86, side * spanPx * 0.42);
    ctx.lineTo(lenPx * 1.02, side * spanPx * 0.42);
    ctx.lineTo(lenPx * 1.0, side * 4);
    ctx.closePath(); ctx.fill();
  }
  // Fuselage: pointed spinner, wide cabin, tapered tail.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-lenPx - 2, 0);
  ctx.quadraticCurveTo(-lenPx * 0.72, -8.5, -lenPx * 0.30, -8);
  ctx.quadraticCurveTo(lenPx * 0.35, -6, lenPx * 1.02, -2.6);
  ctx.lineTo(lenPx * 1.02, 2.6);
  ctx.quadraticCurveTo(lenPx * 0.35, 6, -lenPx * 0.30, 8);
  ctx.quadraticCurveTo(-lenPx * 0.72, 8.5, -lenPx - 2, 0);
  ctx.fill();
  // Cheatline, cowling, canopy glass, fin flash, wheel spats.
  ctx.fillStyle = trim;
  ctx.fillRect(-lenPx * 0.95, -8, lenPx * 0.42, 16);
  ctx.fillRect(-lenPx * 0.30, -2.2, lenPx * 1.05, 4.4);
  ctx.fillStyle = "#bfe8ff";
  ctx.beginPath(); ctx.ellipse(-lenPx * 0.08, 0, lenPx * 0.30, 5.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = trim; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(-lenPx * 0.08, 0, lenPx * 0.30, 5.6, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = trim;
  ctx.beginPath();
  ctx.moveTo(lenPx * 0.74, 0); ctx.lineTo(lenPx * 1.04, -3); ctx.lineTo(lenPx * 1.04, 3);
  ctx.closePath(); ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(-lenPx * 0.05, side * spanPx * 0.30, 13, 5.5, side * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = side < 0 ? RED : GREEN;
    ctx.beginPath(); ctx.arc(lenPx * 0.10, side * spanPx * 0.985, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function drawHangar(ctx, w, h, view) {
  const bw = Math.min(1100, w * 0.88), bh = Math.min(466, h * 0.60);
  const bx = (w - bw) / 2, by = h * 0.125;
  panel(ctx, bx, by, bw, bh, null, "rgba(6,18,32,0.97)");
  text(ctx, "🛠 HANGAR — 4 AIRCRAFT · 18 REFITS", w / 2, by + 40, 27, AMBER, "center", 900);
  text(ctx, `CREDITS ${view.credits} · FEATS ${view.featsEarned}/20 · click aircraft or press 1-4 · R refit shop`,
    w / 2, by + 68, 16.5, CYAN, "center", 900);
  const cardW = (bw - 70) / 4;
  view.aircraft.forEach((plane, i) => {
    const x = bx + 20 + i * (cardW + 10), y = by + 86;
    const owned = view.ownedAircraft.has(plane.id);
    const active = view.activeAircraft === plane.id;
    ctx.fillStyle = active ? "rgba(255,180,58,0.22)" : "rgba(255,255,255,0.05)";
    ctx.strokeStyle = active ? AMBER : EDGE; ctx.lineWidth = active ? 3 : 1.6;
    ctx.beginPath(); ctx.roundRect(x, y, cardW, 182, 10); ctx.fill(); ctx.stroke();
    drawAircraftIcon(ctx, x + cardW / 2, y + 50, cardW, plane);
    text(ctx, plane.name, x + cardW / 2, y + 104, 17, "#ffffff", "center", 900);
    text(ctx, plane.role, x + cardW / 2, y + 126, 13.5, CYAN, "center", 800);
    text(ctx, `${Math.round(plane.cruise * 1.944)} kt · ${plane.fuelLitres} L · stall ${Math.round(plane.stallSpeed * 1.944)} kt`,
      x + cardW / 2, y + 148, 13.5, INK, "center", 700);
    text(ctx, active ? "● FLYING" : owned ? "OWNED — press " + (i + 1) : `${plane.price} cr — press ${i + 1}`,
      x + cardW / 2, y + 174, 15, active ? AMBER : owned ? GREEN : "#ffe9b8", "center", 900);
  });
  // Refit grid: all 18, owned ones lit.
  text(ctx, "REFITS FITTED", bx + 24, by + 292, 16, AMBER, "left", 900);
  view.refits.forEach((refit, i) => {
    const col = i % 6, row = Math.floor(i / 6);
    const x = bx + 24 + col * ((bw - 48) / 6), y = by + 316 + row * 42;
    const owned = view.ownedRefits.has(refit.id);
    ctx.fillStyle = owned ? "rgba(93,255,143,0.16)" : "rgba(255,255,255,0.05)";
    ctx.strokeStyle = owned ? GREEN : "rgba(234,246,255,0.30)"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(x, y - 20, (bw - 48) / 6 - 8, 38, 7); ctx.fill(); ctx.stroke();
    text(ctx, `${owned ? "✓ " : ""}${refit.name}`, x + 8, y - 3, 12.5, owned ? GREEN : INK, "left", 800);
    text(ctx, owned ? refit.effect : `${refit.price} cr · ${refit.effect}`, x + 8, y + 13, 11.5,
      "rgba(234,246,255,0.70)", "left", 700);
  });
  text(ctx, "TAB / R cycles refit purchase · H close hangar · ENTER fly", w / 2, by + bh - 14, 15, CYAN, "center", 800);
}

export function drawBriefingCard(ctx, w, h, view) {
  const bw = Math.min(760, w * 0.66), bh = 330;
  const bx = (w - bw) / 2, by = h * 0.20;
  panel(ctx, bx, by, bw, bh);
  text(ctx, "EMBER ARCHIPELAGO POST", w / 2, by + 48, 34, AMBER, "center", 900);
  text(ctx, "Mail, medicine and rescues across 7 islands — mind fuel, damage and weather.",
    w / 2, by + 80, 16.5, INK, "center", 700);
  const lines = [
    "W/S or ↑/↓ pitch · A/D or ←/→ bank · mouse steers too",
    "SHIFT/CTRL or wheel: throttle · SPACE drop · G gear · B brake",
    "C camera (chase/cockpit/orbit) · M missions · H hangar · P pause",
    "Fly the ring, drop the parcel, winch the survivor, land on the PAPI.",
    "Low fuel or bent parts? Divert to any of the 5 fields and refuel.",
  ];
  lines.forEach((line, i) => text(ctx, line, w / 2, by + 122 + i * 30, 17,
    i === lines.length - 1 ? "#ffe9b8" : INK, "center", 700));
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.roundRect(w / 2 - 170, by + bh - 62, 340, 44, 10); ctx.fill();
  text(ctx, "▶  ENTER — FLY SORTIE " + view.sortieId, w / 2, by + bh - 33, 19, "#101820", "center", 900);
}

export function drawLandingScoreCard(ctx, w, h, card) {
  const bw = 520, bh = 300, bx = (w - bw) / 2, by = h * 0.22;
  panel(ctx, bx, by, bw, bh, `🛬 LANDING AT ${card.field.toUpperCase()}`);
  const rows = [
    ["Touchdown sink", `${card.sink.toFixed(2)} m/s`, card.sinkScore],
    ["Centreline offset", `${Math.abs(card.cross).toFixed(1)} m`, card.centreScore],
    ["Touchdown speed", `${Math.round(card.speedKt)} kt`, card.speedScore],
    ["Zone (past threshold)", `${Math.round(card.along)} m`, card.zoneScore],
  ];
  rows.forEach(([label, value, score], i) => {
    const y = by + 76 + i * 42;
    text(ctx, label, bx + 30, y, 17, INK, "left", 800);
    text(ctx, value, bx + 330, y, 17, CYAN, "right", 900);
    ctx.fillStyle = "rgba(255,255,255,0.13)";
    ctx.fillRect(bx + 346, y - 14, 110, 12);
    ctx.fillStyle = score > 75 ? GREEN : score > 45 ? AMBER : RED;
    ctx.fillRect(bx + 346, y - 14, 110 * score / 100, 12);
    text(ctx, String(Math.round(score)), bx + bw - 24, y, 16, INK, "right", 900);
  });
  const grade = card.total >= 90 ? "GREASED IT ★★★" : card.total >= 72 ? "SMOOTH ★★" :
                card.total >= 50 ? "FIRM BUT FAIR ★" : "ARRIVAL, OF SORTS";
  text(ctx, `${grade} · ${Math.round(card.total)}/100`, w / 2, by + bh - 58, 26,
    card.total >= 72 ? GREEN : AMBER, "center", 900);
  text(ctx, card.note, w / 2, by + bh - 28, 15.5, "#ffe9b8", "center", 800);
}

export function drawCentreBanner(ctx, w, h, title, subtitle, colour = AMBER) {
  const bw = Math.min(680, w * 0.6);
  panel(ctx, (w - bw) / 2, h * 0.30, bw, 118);
  text(ctx, title, w / 2, h * 0.30 + 52, 32, colour, "center", 900);
  text(ctx, subtitle, w / 2, h * 0.30 + 88, 17, INK, "center", 800);
}

// Navigation chart: 7 islands, 5 airfields, storm fronts, aircraft and
// target — the archipelago's whole scope in one glanceable panel.
export function drawChartMap(ctx, w, h, view) {
  const mw = 204, mh = 146, mx = 112, my = h - 374;
  if (w < 900) return;
  panel(ctx, mx, my, mw, mh, "CHART · 7 ISLANDS · 5 FIELDS");
  const scale = (mw - 18) / 12400;
  const px = (x) => mx + mw / 2 + x * scale;
  const py = (z) => my + mh / 2 + 12 + z * scale * 0.92;
  ctx.fillStyle = "rgba(18,64,96,0.85)";
  ctx.fillRect(mx + 7, my + 30, mw - 14, mh - 38);
  ctx.save();
  ctx.beginPath(); ctx.rect(mx + 7, my + 30, mw - 14, mh - 38); ctx.clip();
  // Lat/long graticule every 2 km, like a folded sectional chart.
  ctx.strokeStyle = "rgba(140,200,240,0.28)"; ctx.lineWidth = 1;
  for (let gx = -6000; gx <= 6000; gx += 2000) {
    ctx.beginPath(); ctx.moveTo(px(gx), my + 30); ctx.lineTo(px(gx), my + mh - 8); ctx.stroke();
  }
  for (let gz = -6000; gz <= 6000; gz += 2000) {
    ctx.beginPath(); ctx.moveTo(mx + 7, py(gz)); ctx.lineTo(mx + mw - 7, py(gz)); ctx.stroke();
  }
  for (const isle of ISLANDS_7) {
    ctx.fillStyle = "#c9b078"; // sand rim
    ctx.beginPath();
    ctx.ellipse(px(isle.x), py(isle.z), isle.radius * scale * 1.07, isle.radius * scale * 0.99, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3f7d3a";
    ctx.beginPath();
    ctx.ellipse(px(isle.x), py(isle.z), isle.radius * scale, isle.radius * scale * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#8a6b42";
    ctx.beginPath();
    ctx.ellipse(px(isle.x), py(isle.z), isle.radius * scale * 0.45, isle.radius * scale * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, isle.name.split(" ")[0].toUpperCase(), px(isle.x), py(isle.z) + isle.radius * scale * 0.92 + 10,
      9.5, "rgba(234,246,255,0.92)", "center", 900);
  }
  for (const storm of view.storms || []) {
    ctx.strokeStyle = "rgba(255,120,90,0.9)"; ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.ellipse(px(storm.x), py(storm.z), storm.radius * scale, storm.radius * scale * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = "#ffffff";
  for (const field of AIRFIELDS_5) {
    ctx.save();
    ctx.translate(px(field.x), py(field.z));
    ctx.rotate(field.headingDeg * Math.PI / 180);
    ctx.fillRect(-1.6, -7, 3.2, 14);
    ctx.restore();
  }
  if (view.targetPos) {
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(px(view.targetPos.x), py(view.targetPos.z), 6, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(255,180,58,0.65)"; ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(px(view.state.x), py(view.state.z));
    ctx.lineTo(px(view.targetPos.x), py(view.targetPos.z));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const s = view.state;
  // Range rings at 1/2/3 km around own aircraft.
  ctx.strokeStyle = "rgba(83,224,255,0.40)"; ctx.lineWidth = 1.1;
  for (const ringKm of [1000, 2000, 3000]) {
    ctx.beginPath();
    ctx.ellipse(px(s.x), py(s.z), ringKm * scale, ringKm * scale * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(px(s.x), py(s.z));
  ctx.rotate(s.heading);
  ctx.fillStyle = "#ffd76a";
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, "N ↑", mx + mw - 30, my + 44, 12, CYAN, "left", 900);
}
