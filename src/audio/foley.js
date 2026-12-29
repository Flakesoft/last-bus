let audioCtx = null;
let audioAllowed = false;

function ensureAudio() {
  if (audioCtx) return audioCtx;
  if (!audioAllowed) return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  audioCtx = new AC();
  return audioCtx;
}

function resumeAudio() {
  audioAllowed = true;
  // Create the context here, inside the user-gesture handler. Creating it
  // later (e.g. on the next animation frame) can leave it suspended, and
  // resumeAudio would not run again until the next gesture.
  const ctx = ensureAudio();
  if (ctx && ctx.state === "suspended") {
    ctx.resume();
  }
}

export function startFoley() {
  if (typeof window === "undefined") return;
  window.addEventListener("pointerdown", resumeAudio);
  window.addEventListener("keydown", resumeAudio);
}

function createNoiseBuffer(ctx, seconds) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function makeEngine(ctx, master) {
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.value = 46;
  const lfo = ctx.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = 0.35;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 9;
  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 320;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  osc.start();
  lfo.start();
  return { osc, lfo, gain };
}

function makeRain(ctx, master) {
  const buffer = createNoiseBuffer(ctx, 2);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 2400;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const lfo = ctx.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = 1.2;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.04;
  lfo.connect(lfoGain);
  lfoGain.connect(gain.gain);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start();
  lfo.start();
  return { src, gain, lfo };
}

function makeAirbrake(ctx, master) {
  // Build fresh nodes on every call (like makeDoors/makeBell). The previous
  // version scheduled the gain envelope once at creation time, so by the
  // time start() was called the envelope was long over (silent), and the
  // `started` flag made every later call a no-op.
  return function airBrake() {
    const buffer = createNoiseBuffer(ctx, 1);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1600;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.25, t + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t);
    src.stop(t + 1);
  };
}

function makeDoors(ctx, master) {
  const burstAt = (delay) => {
    const buffer = createNoiseBuffer(ctx, 0.4);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.7;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    const gain = ctx.createGain();
    const t = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.5, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t);
    src.stop(t + 0.4);
  };
  const thudAt = (delay) => {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 55;
    const gain = ctx.createGain();
    const t = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.6, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + 0.3);
  };
  return function pneumaticDoors() {
    burstAt(0);
    thudAt(0);
    burstAt(0.55);
    thudAt(0.55);
  };
}

function makeBell(ctx, master) {
  const strikeAt = (freq, delay) => {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    const t = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.6, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + 1.5);
  };
  return function stopBell() {
    strikeAt(880, 0);
    strikeAt(1174.66, 0.05);
  };
}

function ensureFoleyNodes(foley) {
  if (foley._nodes) return foley._nodes;
  const ctx = ensureAudio();
  if (!ctx) return null;
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  foley._nodes = {
    ctx: ctx,
    engine: makeEngine(ctx, master),
    rain: makeRain(ctx, master),
    airbrake: makeAirbrake(ctx, master),
    doors: makeDoors(ctx, master),
    bell: makeBell(ctx, master)
  };
  return foley._nodes;
}

export function createFoley() {
  return {
    _nodes: null,
    setEngine(on, speedKmh = 0) {
      const n = ensureFoleyNodes(this);
      if (!n) return;
      n.engine.gain.gain.setTargetAtTime(on ? 0.5 : 0, n.ctx.currentTime, 0.15);
      // engine note rises with road speed instead of droning at 46 Hz
      const hz = 42 + Math.min(Math.max(0, speedKmh), 180) * 0.55;
      n.engine.osc.frequency.setTargetAtTime(on ? hz : 42, n.ctx.currentTime, 0.1);
    },
    setRainIntensity(v) {
      const n = ensureFoleyNodes(this);
      if (!n) return;
      const level = Math.max(0, Math.min(1, Number(v) || 0));
      n.rain.gain.gain.setTargetAtTime(level, n.ctx.currentTime, 0.2);
    },
    airBrake() {
      const n = ensureFoleyNodes(this);
      if (n) n.airbrake();
    },
    pneumaticDoors() {
      const n = ensureFoleyNodes(this);
      if (n) n.doors();
    },
    stopBell() {
      const n = ensureFoleyNodes(this);
      if (n) n.bell();
    }
  };
}
