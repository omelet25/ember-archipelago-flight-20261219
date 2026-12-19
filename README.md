# ember-archipelago-flight-20261219

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/omelet25/ember-archipelago-flight-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/omelet25/ember-archipelago-flight-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Ember Archipelago Post: 12 sorties, 24 objectives, 4 aircraft, 18 refits, 20 feats, 7 islands, 5 airfields, 3 storm fronts, 8 lit gauges, PAPI/ILS landings**

A WebGL2 archipelago flight game: carry mail, medicine and rescue winches
across 7 fBm islands between 5 airfields, threading glowing double rings,
dropping parcels, photographing salt pans and landing on PAPI/ILS guidance
down approach-light gantries — while fuel burn, per-part damage (engine,
wing, tail, gear, hull), stalls and 3 drifting storm fronts turn every
sortie into a press-on-or-divert decision. Patchwork farmland, contour-
shaded hills, puff-cloud decks, harbour cranes, fishing boats, wind
turbines and wheeling gulls fill the view between the gauges.

- 12 sorties, each with 2 objectives (24 total): rings, mail/supply drops,
  winch rescues, survey photos, beacons, storm rings, scored landings.
- 4 aircraft (Sparrow, Kestrel, Pelican, Widow), 18 refits with real flight
  effects, 20 feats, credits economy, mission board and hangar.
- 8 lit gauges (ASI with stall arc, attitude, altimeter, turn/gear,
  heading, VSI, RPM, fuel), heading/speed/altitude tapes with trend and
  stall bugs, pitch ladder, terrain-profile strip, mission checklist with
  progress and ETA, fuel + damage decision panel with wind/OAT/QNH,
  PAPI lights and ILS needles. Approaches hold their speed at approach
  throttle, the flare answers with gear down, and ground effect cushions
  the touchdown.
- Keyboard and mouse: W/S pitch, A/D bank, SHIFT/CTRL or wheel throttle,
  SPACE drop, G gear, B brake, C camera (chase/cockpit/orbit), M missions,
  H hangar, P pause. Drag the mouse to steer.
- Procedural WebAudio engine, wind, stall/fuel warnings and chimes.
- No libraries, no network: hand-built WebGL2 terrain/sea/sky/aircraft and
  a Canvas2D cockpit, all from `game/` files.

## Run it

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080 in a desktop browser
```

Hand-in build (Node 22): `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
Title for the entry (under 200 characters, counts match the game):
`Ember Archipelago Post: 12 sorties, 24 objectives, 4 aircraft, 18 refits, 20 feats, 7 islands, 5 airfields, 3 storms, 8 gauges, PAPI/ILS`

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
