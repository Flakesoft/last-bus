function mod(value, span) {
  let m = value % span;
  if (m < 0) m += span;
  return m;
}

function createRainDrops(count) {
  return Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random(),
    len: 8 + Math.random() * 12,
    speed: 240 + Math.random() * 260,
    alpha: 0.15 + Math.random() * 0.35
  }));
}

function createStars(count) {
  return Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random() * 0.8,
    r: 0.4 + Math.random() * 1.2,
    phase: Math.random() * Math.PI * 2
  }));
}

function createCity(count) {
  const buildings = [];
  let x = -20;
  for (let i = 0; i < count; i++) {
    const w = 30 + Math.random() * 80;
    const h = 30 + Math.random() * 110;
    const windows = [];
    for (let wy = h - 8; wy > 0; wy -= 12) {
      for (let wx = 4; wx < w - 6; wx += 14) {
        if (Math.random() < 0.35) {
          windows.push({ x: wx, y: wy, phase: Math.random() * Math.PI * 2 });
        }
      }
    }
    buildings.push({ x, w, h, windows });
    x += w + 4 + Math.random() * 24;
  }
  return buildings;
}

function createWetStreaks(count) {
  // Positions are generated once (normalized 0..1 across the road) so the
  // streaks stay put. Calling Math.random() inside the draw pass made
  // them flicker randomly every frame.
  return Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random(),
    len: 20 + Math.random() * 60,
    warm: Math.random() < 0.3
  }));
}

// Roadside objects along an endless loop of road. Each has a world
// position z (meters); relative distance (z - bus distance, wrapped
// around the loop) drives its perspective size/position each frame,
// so they stream past as the bus moves.
function createRoadsideObjects() {
  const objects = [];
  let z = 8;
  while (z < 720) {
    const side = Math.random() < 0.5 ? 0 : 1;
    objects.push({
      z,
      frac: side === 0 ? -0.16 - Math.random() * 0.14 : 1.16 + Math.random() * 0.14,
      type: Math.random() < 0.45 ? "lamp" : "tree",
      seed: Math.random() * Math.PI * 2
    });
    z += 10 + Math.random() * 14;
  }
  return { objects, loopLength: z + 30 };
}

// How far down the screen (0 = horizon, 1 = at the bus) something
// `relMeters` ahead appears. Hyperbolic falloff gives the usual
// fast-approach effect: distant objects crawl, near ones whip past.
export function perspectiveDepth(relMeters) {
  if (relMeters <= 0) return 1;
  return 1 / (1 + relMeters * 0.035);
}

export function createWindshield() {
  const roadside = createRoadsideObjects();
  return {
    time: 0,
    distance: 0, // odometer, meters driven
    width: 0,
    height: 0,
    rain: { drops: createRainDrops(140), intensity: 1 },
    wiper: { on: false, angle: 0, maxAngle: Math.PI / 2, phase: 0 },
    stars: createStars(50),
    city: createCity(24),
    wetStreaks: createWetStreaks(36),
    roadside: roadside.objects,
    roadsideLoop: roadside.loopLength,
    stopShelters: [] // filled in by main.js from the route data: [{z, name}]
  };
}

export function updateWindshield(ws, dt, speedKmh = 0) {
  ws.time += dt;
  ws.distance += (speedKmh / 3.6) * dt;

  const wiper = ws.wiper;
  if (wiper.on) {
    wiper.phase += dt * 2.4;
    const t = (wiper.phase % (Math.PI * 2)) / Math.PI; // 0..2 over a full sweep cycle
    wiper.angle = wiper.maxAngle * (t <= 1 ? t : 2 - t);
  } else if (wiper.angle > 0) {
    // Park the blade back at angle 0 instead of freezing mid-screen.
    wiper.angle = Math.max(0, wiper.angle - dt * wiper.maxAngle * 1.2);
    if (wiper.angle === 0) wiper.phase = 0;
  }
}

function drawSky(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#03050b");
  g.addColorStop(0.6, "#0a1024");
  g.addColorStop(1, "#101a33");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function drawStars(ctx, ws, w, h) {
  const horizon = h * 0.45;
  for (const s of ws.stars) {
    const x = s.x * w;
    const y = s.y * h;
    if (y > horizon) continue;
    const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(ws.time * 1.5 + s.phase));
    ctx.fillStyle = "rgba(220, 230, 255, " + twinkle.toFixed(2) + ")";
    ctx.beginPath();
    ctx.arc(x, y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMoon(ctx, w, h) {
  const x = w * 0.78;
  const y = h * 0.14;
  const r = Math.min(w, h) * 0.035;
  ctx.save();
  ctx.shadowColor = "rgba(240, 245, 255, 0.9)";
  ctx.shadowBlur = r * 3;
  ctx.fillStyle = "rgba(240, 245, 255, 0.9)";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCity(ctx, ws, w, h) {
  const horizon = h * 0.45;
  for (const b of ws.city) {
    // light enough to separate the silhouette from the sky gradient,
    // otherwise only the lit windows are visible and they float in air
    ctx.fillStyle = "rgba(17, 24, 42, 0.98)";
    ctx.fillRect(b.x, horizon - b.h, b.w, b.h);
    ctx.fillStyle = "rgba(190, 210, 245, 0.18)";
    ctx.fillRect(b.x, horizon - b.h, b.w, 2);
    for (const win of b.windows) {
      const alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(ws.time * 2 + win.phase));
      ctx.fillStyle = "rgba(255, 190, 110, " + alpha.toFixed(2) + ")";
      ctx.fillRect(b.x + win.x, horizon - b.h + win.y, 4, 6);
    }
  }
}

// Road geometry in perspective: narrow at the horizon (vanishing
// point), wide at the bottom of the screen. The previous version used
// a wide rectangle top (0.2w..0.8w at the horizon) with continuous
// divider lines from the vanishing point, which rendered as an
// outlined triangle floating on a black rectangle.
function roadGeometry(w, h) {
  const horizon = h * 0.45;
  const vpX = w / 2;
  return {
    horizon,
    vpX,
    topLeft: vpX - w * 0.045,
    topRight: vpX + w * 0.045,
    botLeft: w * 0.06,
    botRight: w * 0.94
  };
}

function roadPoint(g, h, frac, depth) {
  const topX = g.topLeft + (g.topRight - g.topLeft) * frac;
  const botX = g.botLeft + (g.botRight - g.botLeft) * frac;
  return [topX + (botX - topX) * depth, g.horizon + (h - g.horizon) * depth];
}

function drawRoad(ctx, ws, w, h) {
  const g = roadGeometry(w, h);
  const { horizon } = g;

  // ground below the horizon across the full width, so the sky
  // gradient does not show through as blue blocks beside the road
  ctx.fillStyle = "#06080f";
  ctx.fillRect(0, horizon, w, h - horizon);

  // sidewalks flanking the road, giving the roadside objects
  // something to stand on and reinforcing the perspective
  const quad = (f0, f1) => {
    const [ax, ay] = roadPoint(g, h, f0, 0);
    const [bx, by] = roadPoint(g, h, f1, 0);
    const [cx, cy] = roadPoint(g, h, f1, 1);
    const [dx, dy] = roadPoint(g, h, f0, 1);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(cx, cy);
    ctx.lineTo(dx, dy);
    ctx.closePath();
    ctx.fill();
  };
  ctx.fillStyle = "#0c1018";
  quad(-0.22, 0);
  quad(1, 1.22);

  // road surface first, so the edge/dash strokes drawn afterwards
  // are not painted over by the fill
  const grad = ctx.createLinearGradient(0, horizon, 0, h);
  grad.addColorStop(0, "#171f2e");
  grad.addColorStop(1, "#0a0e16");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(g.topLeft, horizon);
  ctx.lineTo(g.topRight, horizon);
  ctx.lineTo(g.botRight, h);
  ctx.lineTo(g.botLeft, h);
  ctx.closePath();
  ctx.fill();

  // road edges converging to the vanishing point
  ctx.lineCap = "butt";
  ctx.strokeStyle = "rgba(170, 195, 230, 0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(g.topLeft, horizon);
  ctx.lineTo(g.botLeft, h);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(g.topRight, horizon);
  ctx.lineTo(g.botRight, h);
  ctx.stroke();

  // Lane dashes in world space (5m dash, 7m gap), projected through
  // the same perspective curve as the roadside objects. Their phase
  // comes from the odometer, so they stream toward the viewer at a
  // rate matching the bus speed — this is what sells the motion.
  ctx.strokeStyle = "rgba(190, 210, 240, 0.55)";
  const cycle = 12;
  const dashLen = 5;
  const viewDist = 170;
  const phase = mod(ws.distance, cycle);
  for (const frac of [1 / 3, 0.5, 2 / 3]) {
    for (let rel = -phase; rel < viewDist; rel += cycle) {
      if (rel + dashLen < 0) continue;
      const depthNear = perspectiveDepth(Math.max(0, rel));
      const depthFar = perspectiveDepth(rel + dashLen);
      const [x1, y1] = roadPoint(g, h, frac, depthNear);
      const [x2, y2] = roadPoint(g, h, frac, depthFar);
      ctx.lineWidth = 1 + depthNear * 3.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }
}

function drawRoadsideObject(ctx, g, h, obj, rel, sd) {
  const [x, y] = roadPoint(g, h, obj.frac, sd);
  if (obj.type === "lamp") {
    const poleH = 20 + 170 * Math.pow(sd, 1.1);
    const inward = obj.frac < 0.5 ? 1 : -1;
    const armLen = 4 + 26 * sd;
    const topY = y - poleH;
    ctx.strokeStyle = "rgba(160, 175, 200, 0.6)";
    ctx.lineWidth = Math.max(1, 2.5 * sd);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, topY);
    ctx.lineTo(x + inward * armLen, topY);
    ctx.stroke();
    // lamp glow: soft halo + bright core, stronger when near
    const headX = x + inward * armLen;
    ctx.fillStyle = "rgba(255, 214, 150, " + (0.16 * sd).toFixed(2) + ")";
    ctx.beginPath();
    ctx.arc(headX, topY, 4 + 16 * sd, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 230, 180, " + (0.35 + 0.45 * sd).toFixed(2) + ")";
    ctx.beginPath();
    ctx.arc(headX, topY, 1.5 + 4 * sd, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // tree: trunk + layered dark canopy blobs offset by its seed
    const trunkH = 12 + 78 * Math.pow(sd, 1.15);
    const r = 10 + 68 * Math.pow(sd, 1.15);
    ctx.strokeStyle = "rgba(60, 48, 38, 0.9)";
    ctx.lineWidth = Math.max(1, 3 * sd);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - trunkH);
    ctx.stroke();
    ctx.fillStyle = "rgba(14, 32, 22, 0.95)";
    const blobs = [
      [0, -trunkH - r * 0.55, r],
      [-r * 0.55, -trunkH - r * 0.25, r * 0.7],
      [r * 0.55, -trunkH - r * 0.3, r * 0.75]
    ];
    for (const [dx, dy, br] of blobs) {
      ctx.beginPath();
      ctx.arc(x + dx * Math.sin(obj.seed), y + dy, br, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRoadside(ctx, ws, w, h) {
  const g = roadGeometry(w, h);
  const viewDist = 200;
  const visible = [];
  for (const obj of ws.roadside) {
    const rel = mod(obj.z - ws.distance, ws.roadsideLoop);
    if (rel > viewDist) continue; // beyond view, or just passed behind
    visible.push({ obj, rel, sd: perspectiveDepth(rel) });
  }
  // far first, so nearer objects paint over distant ones
  visible.sort((a, b) => b.rel - a.rel);
  for (const v of visible) drawRoadsideObject(ctx, g, h, v.obj, v.rel, v.sd);

  // bus stop shelters (placed by main.js from the route data)
  for (const stop of ws.stopShelters || []) {
    const rel = stop.z - ws.distance;
    if (rel < 0 || rel > viewDist) continue;
    drawStopShelter(ctx, g, h, stop, perspectiveDepth(rel));
  }
}

function drawStopShelter(ctx, g, h, stop, sd) {
  const [x, y] = roadPoint(g, h, 1.24, sd);
  const width = 22 + 150 * sd;
  const postH = 16 + 110 * Math.pow(sd, 1.2);
  const left = x - width / 2;
  const roofY = y - postH;

  ctx.strokeStyle = "rgba(170, 190, 220, 0.55)";
  ctx.lineWidth = Math.max(1, 2.5 * sd);
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(left, roofY);
  ctx.moveTo(left + width, y);
  ctx.lineTo(left + width, roofY);
  ctx.stroke();

  ctx.fillStyle = "rgba(150, 175, 215, 0.5)";
  ctx.fillRect(left - 3 * sd, roofY - 3 * sd, width + 6 * sd, Math.max(1.5, 4 * sd));

  // bench
  ctx.strokeStyle = "rgba(210, 180, 120, 0.6)";
  ctx.beginPath();
  ctx.moveTo(left + 4 * sd, y - postH * 0.38);
  ctx.lineTo(left + width - 4 * sd, y - postH * 0.38);
  ctx.stroke();

  // stop sign placard on the near post
  const signW = 8 + 26 * sd;
  const signH = 6 + 18 * sd;
  ctx.fillStyle = "rgba(235, 240, 250, 0.9)";
  ctx.fillRect(left - signW - 2, roofY, signW, signH);
  if (sd > 0.3) {
    ctx.fillStyle = "#101623";
    ctx.font = "bold " + Math.max(6, 11 * sd) + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("18A", left - 2 - signW / 2, roofY + signH * 0.72);
    ctx.textAlign = "left";
  }
}

function drawWetSurface(ctx, ws, w, h) {
  const g = roadGeometry(w, h);

  ctx.lineWidth = 1;
  for (const s of ws.wetStreaks) {
    const [x, y] = roadPoint(g, h, s.x, s.y);
    if (s.warm) {
      // headlight reflection streak
      ctx.strokeStyle = "rgba(255, 214, 150, 0.12)";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, Math.min(h, y + 2 + s.len * 0.15));
      ctx.stroke();
    } else {
      // wet sheen: soft horizontal streak on the asphalt, clipped
      // to the road edge at that depth
      const rightEdge = roadPoint(g, h, 1, s.y)[0];
      ctx.strokeStyle = "rgba(140, 180, 255, 0.05)";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(Math.min(rightEdge, x + s.len), y + 1);
      ctx.stroke();
    }
  }
}

function drawHeadlightReflections(ctx, w, h) {
  const g = roadGeometry(w, h);
  const { horizon } = g;
  // reflections on the wet road surface: keep the streaks below the
  // horizon and inside the road (previously drawn from the top
  // corners of the screen, crossing the sky/city as thick beams)
  for (const frac of [0.38, 0.62]) {
    const grad = ctx.createLinearGradient(0, horizon, 0, h);
    grad.addColorStop(0, "rgba(255, 214, 150, 0)");
    grad.addColorStop(1, "rgba(255, 214, 150, 0.22)");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 10;
    const [x1, y1] = roadPoint(g, h, frac, 0.05);
    const [x2, y2] = roadPoint(g, h, frac < 0.5 ? 0.25 : 0.75, 1);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

function drawRain(ctx, ws, w, h) {
  const span = h + 40;
  const intensity = Math.max(0, Math.min(1, ws.rain.intensity ?? 1));
  const visible = Math.floor(ws.rain.drops.length * intensity);
  ctx.lineWidth = 1;
  for (let i = 0; i < visible; i++) {
    const d = ws.rain.drops[i];
    const travel = ws.time * d.speed;
    // d.y is normalized 0..1, so scale it to pixels; rain moves down
    // (+travel). Previously `d.y - travel` clustered every drop at
    // y≈0..1 on load and sent them upward.
    const y = mod(d.y * span + travel, span);
    const x = d.x * w;
    ctx.strokeStyle = "rgba(170, 205, 225, " + d.alpha.toFixed(2) + ")";
    ctx.beginPath();
    ctx.moveTo(x, y);
    // slight slant proportional to the streak length, not d.speed * 0.2
    // (which stretched each drop 48-100px sideways)
    ctx.lineTo(x + d.len * 0.18, y + d.len);
    ctx.stroke();
  }
}

function drawWipers(ctx, ws, w, h) {
  const horizon = h * 0.45;
  // Pivots at the bottom of the windshield (tucked behind the
  // dashboard band in the integrated view), blades sweeping the
  // road area. Previously the pivots floated mid-screen at the
  // horizon and the giant blades/arcs crossed the buildings/sky.
  const bladeLen = (h - horizon) * 0.85;
  const cy = h * 0.99;
  for (const side of [0.32, 0.68]) {
    const cx = w * side;
    const dir = side < 0.5 ? 1 : -1;

    // blade at the wiper's current angle, sweeping around vertical
    // (no swept-path arc: at this radius it drew giant domes across
    // the whole windshield)
    const theta = -Math.PI / 2 + dir * (ws.wiper.angle - ws.wiper.maxAngle / 2);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(theta) * bladeLen, cy + Math.sin(theta) * bladeLen);
    ctx.strokeStyle = "rgba(220, 230, 255, 0.7)";
    ctx.lineWidth = 5;
    ctx.stroke();
  }
}

export function renderWindshield(ctx, ws) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ws.width = w;
  ws.height = h;

  drawSky(ctx, w, h);
  drawStars(ctx, ws, w, h);
  drawMoon(ctx, w, h);
  drawCity(ctx, ws, w, h);
  drawRoad(ctx, ws, w, h);
  drawWetSurface(ctx, ws, w, h);
  drawHeadlightReflections(ctx, w, h);
  drawRoadside(ctx, ws, w, h);
  drawRain(ctx, ws, w, h);
  if (ws.wiper.on) {
    drawWipers(ctx, ws, w, h);
  }
}
