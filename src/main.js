import { ROUTE_18A } from "./data/route18a.js";
import { createCockpit, updateCockpit, updateTactileFeedback, pressButton } from "./render/cockpit.js";
import { createWindshield, updateWindshield } from "./render/windshield.js";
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
    game.keys.add(event.code);
    applyInput();
  }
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
    updateWindshield(game.windshield, dt);
  }

  if (game.foley) {
    const engineOn = game.input.throttle || (game.cockpit && game.cockpit.speed > 0);
    game.foley.setEngine(engineOn);
    game.foley.setRainIntensity(game.input.rain ? 0.9 : 0.25);
  }
}

function render() {
  // placeholder pass: the frame is intentionally left blank while the
  // windshield and cockpit draw passes are wired up.
  game.ctx.clearRect(0, 0, game.canvas.width, game.canvas.height);
}

function frame(now) {
  const rawDt = now - game.lastTime;
  const dt = Math.min(Math.max(rawDt / 1000, 0), 0.1);
  game.lastTime = now;

  update(dt);
  render();

  if (game.fpsWindowStart === null || now - game.fpsWindowStart >= 1000) {
    game.fps = game.fpsFrames;
    game.fpsFrames = 0;
    game.fpsWindowStart = now;
  }
  game.fpsFrames++;

  updateClock();
  if (fpsEl) {
    fpsEl.textContent = String(game.fps);
  }
  game.rafId = requestAnimationFrame(frame);
}

function updateClock() {
  if (!clockEl) return;
  const total = Math.floor(game.time);
  const mm = String(Math.floor(total / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  clockEl.textContent = mm + ":" + ss;
}

function init() {
  game.route = ROUTE_18A;
  game.cockpit = createCockpit();
  game.windshield = createWindshield();
  game.foley = createFoley();

  window.addEventListener("resize", resize);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  startFoley();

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
