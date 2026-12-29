import { ROUTE_18A } from "./data/route18a.js";
import { createCockpit, updateCockpit, updateTactileFeedback, pressButton, renderCockpit } from "./render/cockpit.js";
import { createWindshield, updateWindshield, renderWindshield } from "./render/windshield.js";
import { createFoley, startFoley } from "./audio/foley.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const clockEl = document.getElementById("clock");
const fpsEl = document.getElementById("fps");

const KEYMAP = {
  KeyW: "throttle",
  ArrowUp: "throttle",
  KeyS: "brake",
  ArrowDown: "brake",
  KeyF: "wipers",
  KeyR: "rain"
};

const game = {
  running: true,
  canvas: canvas,
  ctx: ctx,
  rafId: null,
  lastTime: 0,
  time: 0,
  dt: 0,
  input: { throttle: false, brake: false, wipers: false, rain: false },
  keys: new Set(),
  route: null,
  cockpit: null,
  windshield: null,
  foley: null,
  fps: 0,
  fpsFrames: 0,
  fpsWindowStart: null
};

let prevInput = { throttle: false, brake: false, wipers: false, rain: false };

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

function onKeyDown(event) {
  if (Object.prototype.hasOwnProperty.call(KEYMAP, event.code)) {
    if (event.code.startsWith("Arrow")) event.preventDefault();
    game.keys.add(event.code);
    applyInput();
  }
}

function onBlur() {
  // Avoid keys getting stuck held when the window loses focus mid-press.
  game.keys.clear();
  applyInput();
}

function onKeyUp(event) {
  if (Object.prototype.hasOwnProperty.call(KEYMAP, event.code)) {
    game.keys.delete(event.code);
    applyInput();
  }
}

function applyInput() {
  game.input.throttle = game.keys.has("KeyW") || game.keys.has("ArrowUp");
  game.input.brake = game.keys.has("KeyS") || game.keys.has("ArrowDown");
  game.input.wipers = game.keys.has("KeyF");
  game.input.rain = game.keys.has("KeyR");

  if (game.cockpit) {
    if (game.input.brake && !prevInput.brake) {
      pressButton(game.cockpit, "brake");
      if (game.foley) game.foley.airBrake();
    }
    if (game.input.wipers && !prevInput.wipers) {
      pressButton(game.cockpit, "wiper");
    }
    if (game.input.rain && !prevInput.rain) {
      pressButton(game.cockpit, "rain");
    }
  }

  prevInput = {
    throttle: game.input.throttle,
    brake: game.input.brake,
    wipers: game.input.wipers,
    rain: game.input.rain
  };
}

function update(dt) {
  game.dt = dt;
  game.time += dt;

  if (game.cockpit) {
    updateCockpit(game.cockpit, dt, game.input);
    updateTactileFeedback(game.cockpit, performance.now());
  }

  if (game.windshield) {
    game.windshield.wiper.on = game.input.wipers;
    game.windshield.rain.intensity = game.input.rain ? 1 : 0.35;
    updateWindshield(game.windshield, dt);
  }

  if (game.foley) {
    const engineOn = game.input.throttle || (game.cockpit && game.cockpit.speed > 0);
    game.foley.setEngine(engineOn);
    game.foley.setRainIntensity(game.input.rain ? 0.9 : 0.25);
  }
}

function render() {
  if (game.windshield) {
    renderWindshield(game.ctx, game.windshield);
  } else {
    game.ctx.clearRect(0, 0, game.canvas.width, game.canvas.height);
  }
  if (game.cockpit) {
    renderCockpit(game.ctx, game.cockpit);
  }
}

function frame(now) {
  const rawDt = now - game.lastTime;
  const dt = Math.min(Math.max(rawDt / 1000, 0), 0.1);
  game.lastTime = now;

  update(dt);
  render();

  game.fpsFrames++;
  if (game.fpsWindowStart === null) {
    game.fpsWindowStart = now;
  } else if (now - game.fpsWindowStart >= 1000) {
    // normalize by the actual elapsed span so slow frames still
    // report approximately the right rate
    game.fps = Math.round((game.fpsFrames * 1000) / (now - game.fpsWindowStart));
    game.fpsFrames = 0;
    game.fpsWindowStart = now;
  }

  updateClock();
  if (fpsEl) {
    fpsEl.textContent = String(game.fps);
  }
  game.rafId = requestAnimationFrame(frame);
}

function updateClock() {
  if (!clockEl) return;
  const total = Math.floor(game.time);
  const hh = String(Math.floor(total / 3600)).padStart(2, "0");
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  clockEl.textContent = hh + ":" + mm + ":" + ss;
}

function init() {
  game.route = ROUTE_18A;
  game.cockpit = createCockpit();
  game.windshield = createWindshield();
  game.foley = createFoley();

  // register the audio-gesture listeners first so resumeAudio runs
  // before onKeyDown (listener order = registration order); otherwise
  // the first brake press would try to play before audio is allowed
  startFoley();
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  resize();
  game.lastTime = performance.now();
  game.fpsWindowStart = performance.now();
  game.rafId = requestAnimationFrame(frame);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
