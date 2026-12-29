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

export function createWindshield() {
  return {
    time: 0,
    width: 0,
    height: 0,
    rain: { drops: createRainDrops(140), intensity: 1 },
    wiper: { on: false, angle: 0, maxAngle: Math.PI / 2, phase: 0 },
    stars: createStars(50),
    city: createCity(24),
    wetStreaks: createWetStreaks(36)
  };
}

export function updateWindshield(ws, dt) {
  ws.time += dt;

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

function drawRoad(ctx, w, h) {
  const g = roadGeometry(w, h);
  const { horizon } = g;

  // ground below the horizon across the full width, so the sky
  // gradient does not show through as blue blocks beside the road
  ctx.fillStyle = "#06080f";
  ctx.fillRect(0, horizon, w, h - horizon);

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

  // perspective dashes on the lane boundaries: segments get longer
  // and thicker toward the viewer (geometric spacing in depth)
  ctx.strokeStyle = "rgba(190, 210, 240, 0.55)";
  let depth = 0.05;
  while (depth < 1) {
    const gap = 0.045 + depth * 0.11;
    const dashEnd = Math.min(1, depth + gap * 0.55);
    ctx.lineWidth = 1 + depth * 3;
    for (const frac of [1 / 3, 0.5, 2 / 3]) {
      const [x1, y1] = roadPoint(g, h, frac, depth);
      const [x2, y2] = roadPoint(g, h, frac, dashEnd);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    depth += gap;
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
  const arcStart = -Math.PI / 2 - ws.wiper.maxAngle / 2;
  const arcEnd = -Math.PI / 2 + ws.wiper.maxAngle / 2;
  for (const side of [0.32, 0.68]) {
    const cx = w * side;
    const dir = side < 0.5 ? 1 : -1;

    // faint swept path
    ctx.beginPath();
    ctx.arc(cx, cy, bladeLen, arcStart, arcEnd);
    ctx.strokeStyle = "rgba(220, 230, 255, 0.15)";
    ctx.lineWidth = 4;
    ctx.stroke();

    // blade at the wiper's current angle, sweeping around vertical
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
  drawRoad(ctx, w, h);
  drawWetSurface(ctx, ws, w, h);
  drawHeadlightReflections(ctx, w, h);
  drawRain(ctx, ws, w, h);
  if (ws.wiper.on) {
    drawWipers(ctx, ws, w, h);
  }
}
