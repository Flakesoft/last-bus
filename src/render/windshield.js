// Eye-level horizon as a fraction of screen height. Lowered from
// 0.45 to 0.50 (camera dropped toward driver eye height): the road
// now fills the lower half and widens aggressively toward the
// viewer, so lane position and lane changes read at a glance
// instead of the previous high, detached vantage.
const HORIZON_FRAC = 0.5;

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

function createCity() {
  // A continuous skyline wall: buildings packed side by side with
  // only a few pixels between them, generated until well past the
  // widest expected viewport so no sky gaps open at the edges.
  const buildings = [];
  let x = -20;
  while (x < 2800) {
    const w = 26 + Math.random() * 58;
    const h = 26 + Math.random() * 120;
    const windows = [];
    for (let wy = h - 8; wy > 0; wy -= 12) {
      for (let wx = 4; wx < w - 6; wx += 14) {
        if (Math.random() < 0.35) {
          windows.push({ x: wx, y: wy, phase: Math.random() * Math.PI * 2 });
        }
      }
    }
    buildings.push({
      x, w, h, windows,
      roofTank: Math.random() < 0.4,
      antenna: Math.random() < 0.3,
      roofX: 0.15 + Math.random() * 0.6
    });
    x += w + 1 + Math.random() * 6;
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
  // Each side is its own stream of street frontage: runs of 2-4
  // buildings shoulder-to-shoulder (small gaps), broken by short
  // stretches of lamps and trees. That continuous built edge is
  // what makes it read as a city street rather than a road through
  // a park with occasional houses.
  const objects = [];
  const fracFor = (side, type) => {
    const offset =
      type === "building" ? 0.52 + Math.random() * 0.08
      : type === "tree" ? 0.3 + Math.random() * 0.08
      : 0.14 + Math.random() * 0.06;
    return side === 0 ? -offset : 1 + offset;
  };
  let loopLength = 750;
  for (const side of [0, 1]) {
    let z = 6 + side * 7;
    while (z < 720) {
      if (Math.random() < 0.62) {
        const run = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < run; i++) {
          objects.push({ z, frac: fracFor(side, "building"), type: "building", seed: Math.random() * Math.PI * 2 });
          z += 11 + Math.random() * 4;
        }
      } else {
        const type = Math.random() < 0.5 ? "lamp" : "tree";
        objects.push({ z, frac: fracFor(side, type), type, seed: Math.random() * Math.PI * 2 });
        z += 9 + Math.random() * 10;
      }
    }
    loopLength = Math.max(loopLength, z + 30);
  }
  return { objects, loopLength };
}

// How far down the screen (0 = horizon, 1 = at the bus) something
// `relMeters` ahead appears. Hyperbolic falloff gives the usual
// fast-approach effect: distant objects crawl, near ones whip past.
export function perspectiveDepth(relMeters) {
  if (relMeters <= 0) return 1;
  return 1 / (1 + relMeters * 0.035);
}

// Oncoming traffic in the far carriageway. Each car has its own
// world z moving opposite to the bus; when it passes, it respawns
// far ahead. Mostly in the outer lane (their driving lane).
function createOncomingCars() {
  const laneFrac = () => (Math.random() < 0.75 ? 0.13 + Math.random() * 0.05 : 0.29 + Math.random() * 0.04);
  return [70, 190, 320, 470].map((z) => ({
    z,
    frac: laneFrac(),
    speedKmh: 38 + Math.random() * 30,
    seed: Math.random() * 10
  }));
}

export function createWindshield() {
  const roadside = createRoadsideObjects();
  return {
    time: 0,
    distance: 0, // odometer, meters driven
    laneX: 1.7, // bus lateral position (set by main from cockpit state)
    width: 0,
    height: 0,
    rain: { drops: createRainDrops(140), intensity: 1 },
    wiper: { on: false, angle: 0, maxAngle: Math.PI / 2, phase: 0 },
    stars: createStars(50),
    city: createCity(),
    wetStreaks: createWetStreaks(36),
    roadside: roadside.objects,
    roadsideLoop: roadside.loopLength,
    oncoming: createOncomingCars(),
    stopShelters: [] // filled in by main.js from the route data: [{z, name}]
  };
}

export function updateWindshield(ws, dt, speedKmh = 0) {
  ws.time += dt;
  ws.distance += (speedKmh / 3.6) * dt;

  for (const car of ws.oncoming || []) {
    car.z -= (car.speedKmh / 3.6) * dt;
    if (car.z - ws.distance < -30) {
      car.z = ws.distance + 190 + Math.random() * 150;
      car.speedKmh = 38 + Math.random() * 30;
      car.frac = Math.random() < 0.75 ? 0.13 + Math.random() * 0.05 : 0.29 + Math.random() * 0.04;
      car.seed = Math.random() * 10;
    }
  }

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
  const horizon = h * HORIZON_FRAC;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#06080d");
  g.addColorStop(0.55, "#0c1017");
  g.addColorStop(0.85, "#181b23");
  g.addColorStop(1, "#0a0c11");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // sodium city glow hugging the horizon
  const glow = ctx.createLinearGradient(0, horizon - 46, 0, horizon);
  glow.addColorStop(0, "rgba(255, 170, 90, 0)");
  glow.addColorStop(1, "rgba(255, 170, 90, 0.07)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, horizon - 46, w, 46);
}

function drawStars(ctx, ws, w, h) {
  const horizon = h * HORIZON_FRAC;
  for (const s of ws.stars) {
    const x = s.x * w;
    const y = s.y * h;
    if (y > horizon) continue;
    const twinkle = 0.15 + 0.4 * (0.5 + 0.5 * Math.sin(ws.time * 1.5 + s.phase));
    ctx.fillStyle = "rgba(220, 230, 255, " + twinkle.toFixed(2) + ")";
    ctx.beginPath();
    ctx.arc(x, y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMoon(ctx, w, h) {
  const x = w * 0.78;
  const y = h * 0.14;
  const r = Math.min(w, h) * 0.028;
  // flat pale disc with craters — no glow halo (the shadowBlur glow
  // was one of the tell-tale "generated UI" looks)
  ctx.fillStyle = "rgba(205, 210, 198, 0.82)";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(150, 152, 142, 0.5)";
  for (const [dx, dy, cr] of [[-0.3, -0.15, 0.22], [0.25, 0.3, 0.16], [0.1, -0.45, 0.12]]) {
    ctx.beginPath();
    ctx.arc(x + dx * r, y + dy * r, cr * r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(220, 225, 215, 0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
  ctx.stroke();
}

function drawCity(ctx, ws, w, h) {
  const horizon = h * HORIZON_FRAC;
  for (const b of ws.city) {
    // light enough to separate the silhouette from the sky gradient,
    // otherwise only the lit windows are visible and they float in air
    ctx.fillStyle = "rgba(17, 24, 42, 0.98)";
    ctx.fillRect(b.x, horizon - b.h, b.w, b.h);
    ctx.fillStyle = "rgba(190, 210, 245, 0.18)";
    ctx.fillRect(b.x, horizon - b.h, b.w, 2);
    // rooftop clutter: water tank / antenna silhouettes
    if (b.roofTank) {
      const tankW = b.w * 0.22;
      ctx.fillRect(b.x + b.roofX * b.w, horizon - b.h - 9, tankW, 9);
    }
    if (b.antenna) {
      ctx.fillRect(b.x + b.roofX * b.w, horizon - b.h - 16, 2, 16);
    }
    for (const win of b.windows) {
      const alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(ws.time * 2 + win.phase));
      ctx.fillStyle = "rgba(255, 190, 110, " + alpha.toFixed(2) + ")";
      ctx.fillRect(b.x + win.x, horizon - b.h + win.y, 4, 6);
    }
    // shadowed base band where the facade meets the far street
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(b.x, horizon - 6, b.w, 6);
  }
  // the far street itself: a faint lit strip along the horizon that
  // the skyline stands on, instead of a razor line against the void
  ctx.fillStyle = "rgba(212, 182, 132, 0.08)";
  ctx.fillRect(0, horizon, w, 2);
}

// Road geometry in perspective: narrow at the horizon (vanishing
// point), wide at the bottom of the screen. The previous version used
// a wide rectangle top (0.2w..0.8w at the horizon) with continuous
// divider lines from the vanishing point, which rendered as an
// outlined triangle floating on a black rectangle.
const ROAD_HALF_M = 4.5; // half the road width in world meters

function roadGeometry(w, h, laneX = 0) {
  const horizon = h * HORIZON_FRAC;
  const vpX = w / 2;
  return {
    horizon,
    vpX,
    laneX,
    // two-way carriageway (median at centre): wide and low from the
    // dropped camera, so both directions and the barrier read clearly
    topLeft: vpX - w * 0.02,
    topRight: vpX + w * 0.02,
    botLeft: w * 0.1,
    botRight: w * 0.9
  };
}

function roadPoint(g, h, frac, depth) {
  const topX = g.topLeft + (g.topRight - g.topLeft) * frac;
  const botX = g.botLeft + (g.botRight - g.botLeft) * frac;
  // lateral shift from steering, scaled by depth (pixels per meter
  // grows toward the viewer), so the road slides under the bus
  const topPxPerM = (g.topRight - g.topLeft) / (2 * ROAD_HALF_M);
  const botPxPerM = (g.botRight - g.botLeft) / (2 * ROAD_HALF_M);
  const shift = (g.laneX ?? 0) * (topPxPerM + (botPxPerM - topPxPerM) * depth);
  return [topX + (botX - topX) * depth - shift, g.horizon + (h - g.horizon) * depth];
}

function drawRoad(ctx, ws, w, h) {
  const g = roadGeometry(w, h, ws.laneX ?? 0);
  const { horizon } = g;

  // ground below the horizon: a graded plane (not a flat void), so
  // the horizon has atmospheric depth and objects sit on something
  const groundGrad = ctx.createLinearGradient(0, horizon, 0, h);
  groundGrad.addColorStop(0, "#10131a");
  groundGrad.addColorStop(0.4, "#0a0c11");
  groundGrad.addColorStop(1, "#05070a");
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizon, w, h - horizon);

  const quadPoints = (f0, f1, depthNear, depthFar) => {
    const [ax, ay] = roadPoint(g, h, f0, depthFar);
    const [bx, by] = roadPoint(g, h, f1, depthFar);
    const [cx, cy] = roadPoint(g, h, f1, depthNear);
    const [dx, dy] = roadPoint(g, h, f0, depthNear);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(cx, cy);
    ctx.lineTo(dx, dy);
    ctx.closePath();
    ctx.fill();
  };
  const quad = (f0, f1) => quadPoints(f0, f1, 1, 0);

  // Scrolling ground strips in world space: verge slabs and pavement
  // slabs whose shade varies per slab (seeded by slab index) with
  // dark seams. Moving ground texture is the strongest cue that the
  // bus is travelling over a surface rather than floating above a
  // black void (the previous full-depth sidewalk quads never moved).
  const hash01 = (n) => {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };
  const groundStrip = (f0, f1, cycle, shades, seams) => {
    const phase = mod(ws.distance, cycle);
    for (let rel = -phase; rel < 200; rel += cycle) {
      const depthNear = perspectiveDepth(Math.max(0, rel));
      const depthFar = perspectiveDepth(rel + cycle);
      const idx = Math.floor((ws.distance + rel) / cycle);
      ctx.fillStyle = shades[Math.floor(hash01(idx + f0 * 31) * shades.length)];
      quadPoints(f0, f1, depthNear, depthFar);
      if (seams) {
        const [sx1, sy1] = roadPoint(g, h, f0, depthNear);
        const [sx2, sy2] = roadPoint(g, h, f1, depthNear);
        ctx.strokeStyle = "rgba(0, 0, 0, 0.5)";
        ctx.lineWidth = Math.max(1, depthNear * 2);
        ctx.beginPath();
        ctx.moveTo(sx1, sy1);
        ctx.lineTo(sx2, sy2);
        ctx.stroke();
      }
    }
  };
  groundStrip(-0.9, -0.22, 7, ["#0b0d11", "#0d0f13", "#090b0e"], false);
  groundStrip(1.22, 1.9, 7, ["#0b0d11", "#0d0f13", "#090b0e"], false);
  groundStrip(-0.22, 0, 3, ["#161a22", "#12161e", "#181c24"], true);
  groundStrip(1, 1.22, 3, ["#151922", "#12161e", "#171b23"], true);

  // dark wet gutters between pavement and carriageway
  ctx.fillStyle = "#05070a";
  quad(-0.045, 0);
  quad(1, 1.045);

  // road surface first, so the edge/dash strokes drawn afterwards
  // are not painted over by the fill
  const grad = ctx.createLinearGradient(0, horizon, 0, h);
  grad.addColorStop(0, "#171f2e");
  grad.addColorStop(1, "#0a0e16");
  ctx.fillStyle = grad;
  ctx.beginPath();
  {
    const [sx1, sy1] = roadPoint(g, h, 0, 0);
    const [sx2, sy2] = roadPoint(g, h, 1, 0);
    const [sx3, sy3] = roadPoint(g, h, 1, 1);
    const [sx4, sy4] = roadPoint(g, h, 0, 1);
    ctx.moveTo(sx1, sy1);
    ctx.lineTo(sx2, sy2);
    ctx.lineTo(sx3, sy3);
    ctx.lineTo(sx4, sy4);
  }
  ctx.closePath();
  ctx.fill();

  // headlight pool on the asphalt ahead of the bus's own lane: a
  // soft warm ellipse that grounds the foreground
  {
    const laneFrac = 0.5 + (ws.laneX ?? 1.7) / (2 * ROAD_HALF_M);
    const [poolX, poolY] = roadPoint(g, h, laneFrac, 0.82);
    const widthAtPool = (g.topRight - g.topLeft) + ((g.botRight - g.botLeft) - (g.topRight - g.topLeft)) * 0.82;
    const rx = widthAtPool * 0.46;
    ctx.save();
    ctx.translate(poolX, poolY);
    ctx.scale(1, 0.34);
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    pool.addColorStop(0, "rgba(255, 214, 150, 0.13)");
    pool.addColorStop(1, "rgba(255, 214, 150, 0)");
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // centre median: concrete strip the barrier sits on, then the
  // barrier wall itself in scrolling world segments (right face,
  // top cap, shaded left face, amber reflectors), far to near
  groundStrip(0.465, 0.535, 6, ["#1b1f26", "#171b21", "#1e222a"], true);
  {
    const bCycle = 6;
    const bPhase = mod(ws.distance, bCycle);
    const poly = (pts, fillStyle) => {
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fill();
    };
    const faceTones = ["#262b34", "#22272f", "#2a3038"];
    const startRel = Math.floor((200 + bPhase) / bCycle) * bCycle - bPhase;
    for (let rel = startRel; rel > -bCycle; rel -= bCycle) {
      const depthNear = perspectiveDepth(Math.max(0, rel));
      const depthFar = perspectiveDepth(rel + bCycle);
      const hNear = 3 + 34 * depthNear;
      const hFar = 3 + 34 * depthFar;
      const [brnX, brnY] = roadPoint(g, h, 0.535, depthNear);
      const [brfX, brfY] = roadPoint(g, h, 0.535, depthFar);
      const [blnX, blnY] = roadPoint(g, h, 0.465, depthNear);
      const [blfX, blfY] = roadPoint(g, h, 0.465, depthFar);
      const trn = [brnX, brnY - hNear];
      const trf = [brfX, brfY - hFar];
      const tln = [blnX, blnY - hNear * 0.92];
      const tlf = [blfX, blfY - hFar * 0.92];
      const idx = Math.floor((ws.distance + rel) / bCycle);
      poly([[brnX, brnY], [brfX, brfY], trf, trn], faceTones[Math.floor(hash01(idx * 3.1) * faceTones.length)]);
      poly([tln, tlf, trf, trn], "#39404c");
      poly([[blnX, blnY], [blfX, blfY], tlf, tln], "#191d24");
      if (depthNear > 0.3) {
        ctx.fillStyle = "rgba(232, 190, 120, 0.85)";
        ctx.beginPath();
        ctx.arc((trn[0] + trf[0]) / 2, (trn[1] + trf[1]) / 2 + hNear * 0.3, 1 + 2 * depthNear, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // curb edge highlights in world-space segments (width grows with
  // depth), so the road/pavement boundary catches light in chunks
  // instead of two perfect ruler lines
  ctx.lineCap = "butt";
  ctx.strokeStyle = "rgba(200, 205, 215, 0.28)";
  {
    const curbCycle = 14;
    const curbPhase = mod(ws.distance, curbCycle);
    for (const frac of [0, 1]) {
      for (let rel = -curbPhase; rel < 200; rel += curbCycle) {
        const depthNear = perspectiveDepth(Math.max(0, rel));
        const depthFar = perspectiveDepth(rel + curbCycle);
        const [x1, y1] = roadPoint(g, h, frac, depthNear);
        const [x2, y2] = roadPoint(g, h, frac, depthFar);
        ctx.lineWidth = Math.max(1, depthNear * 3);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
  }

  // Lane dashes in world space (5m dash, 7m gap), projected through
  // the same perspective curve as the roadside objects. Their phase
  // comes from the odometer, so they stream toward the viewer at a
  // rate matching the bus speed — this is what sells the motion.
  ctx.strokeStyle = "rgba(190, 210, 240, 0.55)";
  const cycle = 12;
  const dashLen = 5;
  const viewDist = 170;
  const phase = mod(ws.distance, cycle);
  // one divider per carriageway (between its two lanes); the
  // median/barrier replaces the old centre dash line
  for (const frac of [0.217, 0.783]) {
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

  // soft contact shadow under everything: the single cheapest way
  // to stop objects looking pasted/floating on the ground plane
  const contactShadow = (cx, cy, rx, alpha = 0.38) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.32);
    ctx.fillStyle = "rgba(0, 0, 0, " + alpha + ")";
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  const fract = (n) => {
    const s = Math.sin(n) * 43758.5453;
    return s - Math.floor(s);
  };

  if (obj.type === "building") {
    drawFrontageBuilding(ctx, x, y, sd, obj.seed, fract);
    return;
  }

  if (obj.type === "lamp") {
    const poleH = 20 + 170 * Math.pow(sd, 1.1);
    const inward = obj.frac < 0.5 ? 1 : -1;
    const armLen = 4 + 26 * sd;
    const topY = y - poleH;
    contactShadow(x, y, 4 + 14 * sd);
    // pool of lamplight on the pavement under the head
    const headX = x + inward * armLen;
    ctx.save();
    ctx.translate(headX, y);
    ctx.scale(1, 0.32);
    ctx.fillStyle = "rgba(255, 196, 120, " + (0.05 + 0.07 * sd).toFixed(2) + ")";
    ctx.beginPath();
    ctx.arc(0, 0, 8 + 26 * sd, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // concrete plinth the pole is bolted to
    ctx.fillStyle = "#262c38";
    ctx.fillRect(x - (2 + 3 * sd), y - (2 + 5 * sd), 4 + 6 * sd, 2 + 5 * sd);
    ctx.strokeStyle = "rgba(160, 175, 200, 0.6)";
    ctx.lineWidth = Math.max(1, 2.5 * sd);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, topY);
    ctx.lineTo(headX, topY);
    ctx.stroke();
    // lamp glow: faint halo + warm core, stronger when near
    ctx.fillStyle = "rgba(255, 196, 120, " + (0.09 * sd).toFixed(2) + ")";
    ctx.beginPath();
    ctx.arc(headX, topY, 3 + 10 * sd, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 216, 160, " + (0.3 + 0.4 * sd).toFixed(2) + ")";
    ctx.beginPath();
    ctx.arc(headX, topY, 1.5 + 4 * sd, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // tree: visible trunk with branches, tree pit, seeded canopy
    const trunkH = 12 + 78 * Math.pow(sd, 1.15);
    const r = 10 + 68 * Math.pow(sd, 1.15);
    contactShadow(x, y, r * 0.85, 0.32);
    // tree pit in the pavement
    ctx.fillStyle = "#070907";
    ctx.fillRect(x - (5 + 16 * sd), y - (1 + 3 * sd), 10 + 32 * sd, 2 + 6 * sd);
    ctx.strokeStyle = "rgba(88, 68, 50, 0.95)";
    ctx.lineWidth = Math.max(1, 4 * sd);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - trunkH);
    ctx.stroke();
    ctx.lineWidth = Math.max(1, 2 * sd);
    ctx.beginPath();
    ctx.moveTo(x, y - trunkH * 0.75);
    ctx.lineTo(x - r * 0.4, y - trunkH - r * 0.25);
    ctx.moveTo(x, y - trunkH * 0.85);
    ctx.lineTo(x + r * 0.38, y - trunkH - r * 0.15);
    ctx.stroke();
    // irregular canopy: seeded overlapping blobs of two dark greens,
    // instead of three symmetric lollipop circles
    for (let i = 0; i < 5; i++) {
      const dx = Math.sin(obj.seed + i * 3.7) * r * 0.62;
      const dy = -trunkH - r * (0.3 + 0.22 * (i % 3)) + Math.cos(obj.seed * 1.3 + i * 2.9) * r * 0.18;
      const br = r * (0.38 + 0.3 * Math.abs(Math.sin(obj.seed * 2.1 + i * 5.3)));
      ctx.fillStyle = i % 2 ? "rgba(12, 26, 18, 0.95)" : "rgba(17, 36, 24, 0.95)";
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, br, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// A street-front building set back from the pavement: flat facade
// with cornice, seeded lit/unlit windows, a darker ground floor,
// and a warm doorway. Seeded per building so it is stable per frame.
function drawFrontageBuilding(ctx, x, y, sd, seed, fract) {
  const bw = 26 + 150 * Math.pow(sd, 1.2);
  const bh = 34 + 230 * Math.pow(sd, 1.25);
  const bx = x - bw / 2;
  const by = y - bh;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.32);
  ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
  ctx.beginPath();
  ctx.arc(0, 0, bw * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tones = ["#141821", "#181419", "#12181b", "#1a1611"];
  ctx.fillStyle = tones[Math.floor(fract(seed * 3.7) * tones.length)];
  ctx.fillRect(bx, by, bw, bh);
  // cornice highlight along the roof edge
  ctx.fillStyle = "rgba(210, 215, 225, 0.18)";
  ctx.fillRect(bx, by, bw, Math.max(1, 3 * sd));

  const cols = 3;
  const rows = Math.max(1, Math.min(5, Math.floor(bh / 34)));
  const cellW = bw / cols;
  const cellH = (bh * 0.72) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = fract(seed * 12.9 + c * 7.3 + r * 13.7);
      const wx = bx + cellW * c + cellW * 0.25;
      const wy = by + bh * 0.08 + cellH * r + cellH * 0.2;
      const ww = cellW * 0.5;
      const wh = cellH * 0.55;
      ctx.fillStyle = p > 0.5 ? "rgba(232, 190, 120, " + (0.35 + p * 0.45).toFixed(2) + ")" : "rgba(9, 13, 19, 0.85)";
      ctx.fillRect(wx, wy, ww, wh);
    }
  }

  // ground floor band + doorway
  ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
  ctx.fillRect(bx, y - bh * 0.16, bw, bh * 0.16);
  if (sd > 0.3) {
    ctx.fillStyle = "rgba(232, 190, 120, 0.7)";
    ctx.fillRect(bx + bw * 0.42, y - bh * 0.15, bw * 0.16, bh * 0.15);
  }
}

function drawOncomingCars(ctx, ws, w, h) {
  const g = roadGeometry(w, h, ws.laneX ?? 0);
  const tones = ["#3a4149", "#4a3a3a", "#323c46", "#3d4438", "#2c2f36"];
  const visible = (ws.oncoming || [])
    .map((car) => ({ car, rel: car.z - ws.distance }))
    .filter((v) => v.rel > -10 && v.rel < 200)
    .sort((a, b) => b.rel - a.rel);

  for (const { car, rel } of visible) {
    const sd = perspectiveDepth(Math.max(0, rel));
    const [x, y] = roadPoint(g, h, car.frac, sd);
    const carW = 16 + 78 * Math.pow(sd, 1.1);
    const carH = carW * 0.52;
    const tone = tones[Math.floor(Math.abs(Math.sin(car.seed * 7.3)) * tones.length) % tones.length];

    // headlight pool spilling toward the bus + contact shadow
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.32);
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.arc(0, 0, carW * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 214, 150, " + (0.05 + 0.09 * sd).toFixed(2) + ")";
    ctx.beginPath();
    ctx.arc(0, carW * 0.7, carW * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // body + cabin (front view, approaching)
    ctx.fillStyle = tone;
    ctx.fillRect(x - carW / 2, y - carH * 0.72, carW, carH * 0.72);
    ctx.fillStyle = "#0d1218";
    ctx.fillRect(x - carW * 0.32, y - carH, carW * 0.64, carH * 0.42);
    // wheels
    ctx.fillStyle = "#08090b";
    ctx.fillRect(x - carW / 2 + carW * 0.04, y - carH * 0.2, carW * 0.16, carH * 0.2);
    ctx.fillRect(x + carW / 2 - carW * 0.2, y - carH * 0.2, carW * 0.16, carH * 0.2);
    // grille
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillRect(x - carW * 0.18, y - carH * 0.3, carW * 0.36, carH * 0.12);
    // headlights: halo + core
    for (const side of [-1, 1]) {
      const hx = x + side * carW * 0.32;
      const hy = y - carH * 0.44;
      ctx.fillStyle = "rgba(255, 233, 187, 0.22)";
      ctx.beginPath();
      ctx.arc(hx, hy, 2 + 7 * sd, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 240, 200, 0.95)";
      ctx.beginPath();
      ctx.arc(hx, hy, 1.2 + 3 * sd, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawRoadside(ctx, ws, w, h) {
  const g = roadGeometry(w, h, ws.laneX ?? 0);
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
  const g = roadGeometry(w, h, ws.laneX ?? 0);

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

function drawHeadlightReflections(ctx, ws, w, h) {
  const g = roadGeometry(w, h, ws.laneX ?? 0);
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
  const horizon = h * HORIZON_FRAC;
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

function drawVignette(ctx, w, h) {
  // gentle photographic falloff toward the corners; flattens the
  // "vector shapes on a gradient" look of the bare scene
  const g = ctx.createRadialGradient(w / 2, h * HORIZON_FRAC, Math.min(w, h) * 0.42, w / 2, h * HORIZON_FRAC, Math.max(w, h) * 0.78);
  g.addColorStop(0, "rgba(0, 0, 0, 0)");
  g.addColorStop(0.62, "rgba(0, 0, 0, 0)");
  g.addColorStop(1, "rgba(0, 0, 0, 0.36)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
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
  drawHeadlightReflections(ctx, ws, w, h);
  drawRoadside(ctx, ws, w, h);
  drawOncomingCars(ctx, ws, w, h);
  drawRain(ctx, ws, w, h);
  drawVignette(ctx, w, h);
  if (ws.wiper.on) {
    drawWipers(ctx, ws, w, h);
  }
}
