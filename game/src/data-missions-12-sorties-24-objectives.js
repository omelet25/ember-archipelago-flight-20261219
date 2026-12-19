// Mission board data: 12 sorties, each with 2 objectives = 24 objectives.
// Objective types: ring, drop (mail/supply, press SPACE), rescue (slow low
// pass), photo (steady pass), land (scored touchdown at a named field),
// storm-ring (ring inside a front), beacon (overfly a landmark).
// Start point is the sortie's home airfield; fuel and damage carry the
// decision of pressing on or diverting to any of the 5 fields.

export const OBJECTIVE_TYPES = {
  ring: "Thread the glowing ring",
  drop: "Drop the parcel with SPACE",
  rescue: "Slow low pass to winch the survivor",
  photo: "Steady pass for a survey photo",
  land: "Land and stop at the named field",
  "storm-ring": "Thread the ring inside the storm front",
  beacon: "Overfly the beacon low",
};

const O = (type, label, x, z, alt, field = -1) => ({ type, label, x, z, alt, field });

export const SORTIES_12 = [
  { id: 1, name: "Morning Mail Run", home: 0, pay: 420, par: 300, weather: "Calm dawn",
    brief: "Rings over the harbour, then mail for Emberhome town.",
    objectives: [O("ring", "Harbour ring", 700, -350, 210), O("drop", "Mail drop: Emberhome Town", 420, 240, 150)] },
  { id: 2, name: "Gullrest Medicine", home: 0, pay: 560, par: 420, weather: "Sea breeze",
    brief: "Medicine north-west to Gullrest, land on the strip.",
    objectives: [O("drop", "Medicine drop: Gullrest Harbour", -2750, -3100, 170), O("land", "Land: Gullrest Strip", -3300, -2250, 34, 1)] },
  { id: 3, name: "Salt Pan Survey", home: 2, pay: 540, par: 400, weather: "Haze",
    brief: "Photograph the salt pans, then thread the lagoon ring.",
    objectives: [O("photo", "Photo: Salt Pans", 3950, -3200, 260), O("ring", "Lagoon ring", 2900, -2100, 190)] },
  { id: 4, name: "Wreck Rescue", home: 1, pay: 720, par: 480, weather: "Swell rising",
    brief: "A survivor clings to the Far Shoal wreck. Winch, then home.",
    objectives: [O("rescue", "Rescue: Far Shoal Wreck", -900, -4700, 90), O("land", "Land: Gullrest Strip", -3300, -2250, 34, 1)] },
  { id: 5, name: "Fuel Ferry East", home: 0, pay: 680, par: 520, weather: "Crosswind",
    brief: "Ferry fuel drums to Saltmarsh; mind the burn on the way back.",
    objectives: [O("drop", "Fuel drop: Saltmarsh Field", 3350, -2550, 160), O("ring", "Channel ring", 1800, -1400, 230)] },
  { id: 6, name: "Pinecrest Timber Post", home: 3, pay: 600, par: 430, weather: "Valley mist",
    brief: "Post for the sawmill, then a ridge ring in thin air.",
    objectives: [O("drop", "Post drop: Pinecrest Sawmill", -4150, 2050, 320), O("ring", "Ridge ring", -3000, 1600, 520)] },
  { id: 7, name: "Lantern Festival Lights", home: 4, pay: 580, par: 390, weather: "Dusk",
    brief: "Overfly the shrine at dusk and land by lamp-light.",
    objectives: [O("beacon", "Beacon: Lantern Shrine", 1250, 4050, 190), O("land", "Land: Lantern Field", 900, 3350, 22, 4)] },
  { id: 8, name: "Front Kestrel Crossing", home: 0, pay: 900, par: 500, weather: "Storm front",
    brief: "Thread Kestrel's ring, then deliver to Saltmarsh in the rain.",
    objectives: [O("storm-ring", "Storm ring: Front Kestrel", 2100, -900, 340), O("land", "Land: Saltmarsh Field", 3350, -2550, 20, 2)] },
  { id: 9, name: "Widow Peak Beacon", home: 2, pay: 860, par: 470, weather: "Mountain wave",
    brief: "Light the Widow beacon, drop supplies on the shoulder.",
    objectives: [O("beacon", "Beacon: Widow Peak", 4300, 1900, 640), O("drop", "Supply drop: Widow shoulder", 3950, 2250, 520)] },
  { id: 10, name: "Night Mail South", home: 0, pay: 820, par: 540, weather: "Night, PAPI lit",
    brief: "Night mail to Lantern Cay; fly the PAPI all the way down.",
    objectives: [O("ring", "Moonlit ring", 500, 1900, 280), O("land", "Land: Lantern Field", 900, 3350, 22, 4)] },
  { id: 11, name: "Two Rescues, One Tank", home: 4, pay: 980, par: 600, weather: "Front Mackerel",
    brief: "Two winch rescues on one tank. Divert if the gauge says so.",
    objectives: [O("rescue", "Rescue: south raft", 1500, 2900, 80), O("rescue", "Rescue: Emberhome raft", 900, 900, 80)] },
  { id: 12, name: "Archipelago Grand Tour", home: 0, pay: 1400, par: 780, weather: "All of it",
    brief: "The full tour: storm ring over Widow, grand landing at home.",
    objectives: [O("storm-ring", "Storm ring: Front Widow", 3900, 900, 420), O("land", "Land: Emberhome Field", -150, 620, 26, 0)] },
];

export const OBJECTIVES_TOTAL_24 = SORTIES_12.reduce((n, s) => n + s.objectives.length, 0);

export function sortieById(id) {
  return SORTIES_12.find((s) => s.id === id) || SORTIES_12[0];
}
