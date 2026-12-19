// Hangar data: 4 aircraft, 18 refits, 20 feats. Every entry is selectable
// or earnable in game; refit effects feed the flight model directly.

export const AIRCRAFT_4 = [
  { id: "sparrow", name: "Sparrow Postplane", role: "Mail runner", price: 0,
    maxSpeed: 72, cruise: 52, stallSpeed: 21, climb: 7.5, turnRate: 0.85,
    fuelLitres: 210, burnPerSec: 0.17, hull: 100, cargoKg: 180,
    body: [0.92, 0.45, 0.16], trim: [0.12, 0.22, 0.38], wingSpan: 11.4,
    blurb: "Forgiving trainer that carries the morning mail." },
  { id: "kestrel", name: "Kestrel Scout", role: "Photo / rescue spotter", price: 900,
    maxSpeed: 88, cruise: 64, stallSpeed: 24, climb: 10.5, turnRate: 1.05,
    fuelLitres: 180, burnPerSec: 0.23, hull: 82, cargoKg: 90,
    body: [0.16, 0.42, 0.55], trim: [0.95, 0.80, 0.25], wingSpan: 10.2,
    blurb: "Fast, twitchy, superb climb for ridge work." },
  { id: "pelican", name: "Pelican Freighter", role: "Fuel & supply ferry", price: 1600,
    maxSpeed: 64, cruise: 47, stallSpeed: 19, climb: 5.8, turnRate: 0.62,
    fuelLitres: 420, burnPerSec: 0.27, hull: 140, cargoKg: 650,
    body: [0.88, 0.84, 0.72], trim: [0.62, 0.18, 0.14], wingSpan: 15.8,
    blurb: "Slow barge with a cavernous hold and long legs." },
  { id: "widow", name: "Widow Stormrider", role: "Storm / night courier", price: 2600,
    maxSpeed: 96, cruise: 70, stallSpeed: 26, climb: 11.5, turnRate: 0.95,
    fuelLitres: 300, burnPerSec: 0.31, hull: 118, cargoKg: 240,
    body: [0.16, 0.17, 0.24], trim: [0.95, 0.55, 0.12], wingSpan: 12.6,
    blurb: "Reinforced, de-iced, and happiest inside a front." },
];

export const REFITS_18 = [
  { id: "tank",    name: "Long-range tank",      price: 350, effect: "fuel+35%",        apply: (s) => { s.fuelCap *= 1.35; } },
  { id: "lean",    name: "Lean-mixture kit",     price: 300, effect: "burn-22%",        apply: (s) => { s.burn *= 0.78; } },
  { id: "prop",    name: "Fine-pitch propeller", price: 420, effect: "climb+18%",       apply: (s) => { s.climb *= 1.18; } },
  { id: "turbo",   name: "Turbocharger",         price: 780, effect: "speed+9 m/s",     apply: (s) => { s.maxSpeed += 9; s.cruise += 6; } },
  { id: "flaps",   name: "Fowler flaps",         price: 380, effect: "stall-4 m/s",     apply: (s) => { s.stallSpeed -= 4; } },
  { id: "aileron", name: "Boosted ailerons",     price: 360, effect: "turn+22%",        apply: (s) => { s.turnRate *= 1.22; } },
  { id: "spar",    name: "Carbon wing spar",     price: 520, effect: "wing armour x2",  apply: (s) => { s.armour.wing *= 2; } },
  { id: "plate",   name: "Hull plating",         price: 460, effect: "hull+45",         apply: (s) => { s.hullMax += 45; } },
  { id: "gear",    name: "Tundra gear",          price: 340, effect: "rough-field ok",  apply: (s) => { s.armour.gear *= 2.2; } },
  { id: "deice",   name: "De-ice boots",         price: 440, effect: "storm calm 50%",  apply: (s) => { s.stormCalm += 0.5; } },
  { id: "gyro",    name: "Attitude gyro pro",    price: 260, effect: "steady in cloud", apply: (s) => { s.stormCalm += 0.25; } },
  { id: "ils",     name: "ILS receiver",         price: 390, effect: "needles to 6 km", apply: (s) => { s.ilsRange = 6000; } },
  { id: "radio",   name: "Long-wave radio",      price: 240, effect: "early warnings",  apply: (s) => { s.radioRange = 9000; } },
  { id: "winch",   name: "Rescue winch",         price: 480, effect: "rescue radius x2",apply: (s) => { s.rescueRadius *= 2; } },
  { id: "camera",  name: "Survey camera",        price: 320, effect: "photo radius x2", apply: (s) => { s.photoRadius *= 2; } },
  { id: "seal",    name: "Self-seal fuel lines", price: 410, effect: "leak-proof",      apply: (s) => { s.leakProof = true; } },
  { id: "brake",   name: "Carbon brakes",        price: 290, effect: "stop 40% shorter",apply: (s) => { s.brakePower *= 1.7; } },
  { id: "lamp",    name: "Landing lamp array",   price: 220, effect: "night strip glow",apply: (s) => { s.lampPower = 2; } },
];

export const FEATS_20 = [
  { id: "first-post",   name: "First Post",        hint: "Complete any sortie" },
  { id: "ring-runner",  name: "Ring Runner",       hint: "Thread 5 target rings" },
  { id: "ring-ace",     name: "Ring Ace",          hint: "Thread 15 target rings" },
  { id: "greased",      name: "Greased It",        hint: "Land with score 90+" },
  { id: "centreline",   name: "Centreline Saint",  hint: "Touch down within 3 m of centre" },
  { id: "feather",      name: "Feather Touch",     hint: "Touch down under 1.2 m/s sink" },
  { id: "fumes",        name: "On Fumes",          hint: "Land with under 8% fuel" },
  { id: "divert",       name: "Wise Divert",       hint: "Land at an alternate field" },
  { id: "storm-rider",  name: "Storm Rider",       hint: "Fly 60 s inside a front" },
  { id: "night-owl",    name: "Night Owl",         hint: "Land after dark" },
  { id: "stall-save",   name: "Stall Save",        hint: "Recover from a full stall" },
  { id: "mail-mule",    name: "Mail Mule",         hint: "Deliver 6 mail drops" },
  { id: "lifeline",     name: "Lifeline",          hint: "Complete 3 rescues" },
  { id: "ferryman",     name: "Ferryman",          hint: "Ferry fuel twice" },
  { id: "surveyor",     name: "Surveyor",          hint: "Take 6 survey photos" },
  { id: "archipelago",  name: "Archipelago Tour",  hint: "Land on 5 different fields" },
  { id: "fleet",        name: "Full Fleet",        hint: "Own all 4 aircraft" },
  { id: "refit-shop",   name: "Refit Shop",        hint: "Fit 9 refits" },
  { id: "rich-post",    name: "Rich Postmaster",   hint: "Hold 5,000 credits" },
  { id: "twelve",       name: "Twelve Sorties",    hint: "Complete all 12 sorties" },
];

export function buildAircraftStats(aircraft, ownedRefits) {
  const stats = {
    maxSpeed: aircraft.maxSpeed, cruise: aircraft.cruise,
    stallSpeed: aircraft.stallSpeed, climb: aircraft.climb,
    turnRate: aircraft.turnRate, fuelCap: aircraft.fuelLitres,
    burn: aircraft.burnPerSec, hullMax: aircraft.hull,
    armour: { engine: 1, wing: 1, tail: 1, gear: 1, hull: 1 },
    stormCalm: 0, ilsRange: 3200, radioRange: 4500,
    rescueRadius: 130, photoRadius: 220, leakProof: false,
    brakePower: 1, lampPower: 1,
  };
  for (const refit of REFITS_18) if (ownedRefits.has(refit.id)) refit.apply(stats);
  return stats;
}
