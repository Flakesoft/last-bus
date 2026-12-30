import { ROUTE_18A } from "./data/route18a.js";
import { createCockpit, updateCockpit, updateTactileFeedback, pressButton, renderCockpit } from "./render/cockpit.js";
import { createWindshield, updateWindshield, renderWindshield } from "./render/windshield.js";
import { createFoley, startFoley } from "./audio/foley.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const clockEl = document.getElementById("clock");
const fpsEl = document.getElementById("fps");
const nextStopEl = document.getElementById("next-stop");
const stopDistEl = document.getElementById("stop-dist");
const servedEl = document.getElementById("served");
const promptEl = document.getElementById("prompt");

// Route distances are compressed (16 km of route -> ~1.9 km of driving,
// roughly a 3-minute night run) so stops actually happen in a session.
const ROUTE_METERS_PER_KM = 120;
const scaledStops = ROUTE_18A.stops.map((s) => ({
  name: s.name,
  z: s.distance * ROUTE_METERS_PER_KM
}));

// Stops[0] is the origin the bus departs from, so the first target is
// index 1 and it counts as already served.
const routeState = {
  nextIndex: 1,
  served: 1,
  missed: 0,
  dwelling: false,
  dwellEndsAt: 0,
  notice: "",
  noticeUntil: 0
};

const KEYMAP = {
  KeyW: "throttle",
  ArrowUp: "throttle",
  KeyS: "brake",
  ArrowDown: "brake",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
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
  input: { throttle: false, brake: false, left: false, right: false, wipers: false, rain: false },
  keys: new Set(),
  route: null,
  cockpit: null,
  windshield: null,
  foley: null,
  fps: 0,
  fpsFrames: 0,
  fpsWindowStart: null
};

let prevInput = { throttle: false, brake: false, left: false, right: false, wipers: false, rain: false };

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

function onKeyDown(event) {
  if (event.code === "KeyT" && !event.repeat) {
    restartRoute();
    return;
  }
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
  game.input.left = game.keys.has("KeyA") || game.keys.has("ArrowLeft");
  game.input.right = game.keys.has("KeyD") || game.keys.has("ArrowRight");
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
    left: game.input.left,
    right: game.input.right,
    wipers: game.input.wipers,
    rain: game.input.rain
  };
}

function currentStop() {
  return scaledStops[routeState.nextIndex] || null;
}

function restartRoute() {
  routeState.nextIndex = 1;
  routeState.served = 1;
  routeState.missed = 0;
  routeState.dwelling = false;
  routeState.notice = "";
  routeState.noticeUntil = 0;
  if (game.windshield) game.windshield.distance = 0;
  if (game.cockpit) {
    game.cockpit.speed = 0;
    game.cockpit.rpm = 0;
    game.cockpit.fuel = 100;
    game.cockpit.steer = 0;
    game.cockpit.laneX = 1.7;
    game.cockpit.doorsTarget = 0;
    game.cockpit.doorAmount = 0;
  }
  updateRouteHud(true);
}

// Stop logic: arrive by braking to (near) a halt inside the shelter
// zone, doors open for a few seconds, then the bus pulls away. Blow
// past the zone and the stop counts as missed.
function updateRoute() {
  const stop = currentStop();

  if (routeState.dwelling) {
    if (game.cockpit) game.cockpit.doorsTarget = 1;
    if (game.time >= routeState.dwellEndsAt) {
      routeState.dwelling = false;
      routeState.nextIndex++;
      routeState.notice = "doors closing…";
      routeState.noticeUntil = game.time + 2.5;
      if (game.cockpit) game.cockpit.doorsTarget = 0;
      if (game.foley) game.foley.pneumaticDoors();
    }
    updateRouteHud();
    return;
  }

  if (!stop || !game.windshield) {
    updateRouteHud();
    return;
  }

  const dist = stop.z - game.windshield.distance;
  const speed = game.cockpit ? game.cockpit.speed : 0;

  if (dist < 35 && dist > -12 && speed < 2.5) {
    routeState.dwelling = true;
    routeState.dwellEndsAt = game.time + 5;
    routeState.served++;
    if (game.cockpit) game.cockpit.doorsTarget = 1;
    if (game.foley) {
      game.foley.stopBell();
      game.foley.pneumaticDoors();
    }
  } else if (dist <= -12) {
    routeState.missed++;
    routeState.nextIndex++;
    routeState.notice = "missed stop — " + stop.name;
    routeState.noticeUntil = game.time + 4;
    if (game.foley) game.foley.stopBell();
  }

  updateRouteHud();
}

const hudCache = {};
function setHudText(el, key, text, force) {
  if (!el) return;
  if (force || hudCache[key] !== text) {
    el.textContent = text;
    hudCache[key] = text;
  }
}

function updateRouteHud(force = false) {
  const stop = currentStop();
  const dist = stop && game.windshield ? stop.z - game.windshield.distance : 0;

  let prompt = "";
  if (routeState.dwelling && stop) {
    prompt = stop.name + " — doors open";
  } else if (!stop) {
    prompt = "end of the line — press t to run it again";
  } else if (game.time < routeState.noticeUntil) {
    prompt = routeState.notice;
  } else if (dist < 140 && dist >= -12) {
    prompt = stop.name + " — brake to a stop at the shelter";
  }

  setHudText(nextStopEl, "nextStop", stop ? stop.name : "— (end of line)", force);
  setHudText(stopDistEl, "stopDist", stop ? (dist >= 0 ? Math.round(dist) + " m" : "passed") : "—", force);
  const servedText =
    routeState.served + " / " + scaledStops.length +
    (routeState.missed ? " (" + routeState.missed + " missed)" : "");
  setHudText(servedEl, "served", servedText, force);
  setHudText(promptEl, "prompt", prompt, force);
}

function update(dt) {
  game.dt = dt;
  game.time += dt;

  // while dwelling at a stop the bus stays put with the brake on,
  // whatever the pedals say
  const effectiveInput = routeState.dwelling
    ? { throttle: false, brake: true, left: false, right: false, wipers: game.input.wipers, rain: game.input.rain }
    : game.input;

  if (game.cockpit) {
    updateCockpit(game.cockpit, dt, effectiveInput);
    updateTactileFeedback(game.cockpit, performance.now());
  }

  if (game.windshield) {
    game.windshield.wiper.on = game.input.wipers;
    game.windshield.rain.intensity = game.input.rain ? 1 : 0.35;
    game.windshield.laneX = game.cockpit ? (game.cockpit.laneX ?? 0) : 0;
    updateWindshield(game.windshield, dt, game.cockpit ? game.cockpit.speed : 0);
  }

  updateRoute();

  if (game.foley) {
    const engineOn = effectiveInput.throttle || (game.cockpit && game.cockpit.speed > 0);
    game.foley.setEngine(engineOn, game.cockpit ? game.cockpit.speed : 0);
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
  game.windshield.stopShelters = scaledStops;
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
  updateRouteHud(true);
  game.lastTime = performance.now();
  game.fpsWindowStart = performance.now();
  game.rafId = requestAnimationFrame(frame);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
