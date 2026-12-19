// Procedural WebAudio: engine drone tied to throttle/RPM, stall and fuel
// warnings, objective chime, touchdown thump, radio squelch. No audio
// files; everything is oscillators and filtered noise, started on the
// first user gesture so browsers allow it.

export function createFlightAudio() {
  let ctx = null, engineOsc = null, engineGain = null, windGain = null;
  let warningTimer = 0;
  const played = { engine: false, warning: 0, chime: 0, thump: 0 };

  function ensureStarted() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass"; engineFilter.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    // Wind: looping noise buffer through a bandpass, gain follows airspeed.
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = noise; source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass"; band.frequency.value = 900; band.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    source.connect(band).connect(windGain).connect(ctx.destination);
    source.start();
    played.engine = true;
    return true;
  }

  function blip(freq, seconds, type = "sine", volume = 0.16, when = 0) {
    if (!ctx) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    const t = ctx.currentTime + when;
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t); osc.stop(t + seconds + 0.02);
  }

  return {
    played,
    unlock: ensureStarted,
    update(state, dt, warnings) {
      if (!ctx) return;
      const rpm = state.engineOut ? 0 : 0.18 + state.throttle * 0.82;
      engineOsc.frequency.setTargetAtTime(46 + rpm * 92, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(state.engineOut ? 0.004 : 0.018 + rpm * 0.05, ctx.currentTime, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.09, state.speed / 900), ctx.currentTime, 0.15);
      warningTimer -= dt;
      if (warnings.stall && warningTimer <= 0) {
        blip(880, 0.16, "square", 0.07); blip(880, 0.16, "square", 0.07, 0.2);
        played.warning++; warningTimer = 0.85;
      } else if (warnings.fuel && warningTimer <= 0) {
        blip(620, 0.22, "triangle", 0.10);
        played.warning++; warningTimer = 2.4;
      }
    },
    chime() { blip(784, 0.18, "sine", 0.16); blip(1175, 0.30, "sine", 0.16, 0.13); played.chime++; },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.34, "triangle", 0.16, i * 0.14)); played.chime++; },
    thump(hard) { blip(hard ? 58 : 82, hard ? 0.5 : 0.28, "sine", hard ? 0.34 : 0.2); played.thump++; },
    radio() { blip(1320, 0.07, "square", 0.045); blip(990, 0.07, "square", 0.045, 0.09); },
    dropWhistle() { if (ctx) { const o = ctx.createOscillator(), g = ctx.createGain();
      const t = ctx.currentTime; o.type = "sine";
      o.frequency.setValueAtTime(1400, t);
      o.frequency.exponentialRampToValueAtTime(420, t + 0.7);
      g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.75); } },
  };
}
