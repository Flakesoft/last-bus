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

export function createWindshield() {
  return {
    time: 0,
    width: 0,
    height: 0,
    rain: { drops: createRainDrops(140), intensity: 1 },
    wiper: { on: false, angle: 0, maxAngle: Math.PI / 2 },
    stars: createStars(50),
    city: createCity(24)
  };
}

export function updateWindshield(ws, dt) {
  ws.time += dt;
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
    ctx.fillStyle = "rgba(8, 11, 20, 0.95)";
    ctx.fillRect(b.x, horizon - b.h, b.w, b.h);
    for (const win of b.windows) {
      const alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(ws.time * 2 + win.phase));
      ctx.fillStyle = "rgba(255, 190, 110, " + alpha.toFixed(2) + ")";
      ctx.fillRect(b.x + win.x, horizon - b.h + win.y, 4, 6);
    }
  }
}

function drawRoad(ctx, w, h) {
  const horizon = h * 0.45;
  const vpX = w / 2;
  const leftX = w * 0.2;
  const rightX = w * 0.8;

  // perspective frame
  ctx.lineCap = "butt";
  ctx.strokeStyle = "#0a0d16";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(leftX, horizon);
  ctx.lineTo(leftX, h);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(rightX, horizon);
  ctx.lineTo(rightX, h);
  ctx.stroke();

  // lane divider lines converging to the vanishing point
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(160, 185, 220, 0.55)";
  for (const t of [0.35, 0.65]) {
    const x = w * t;
    ctx.beginPath();
    ctx.moveTo(vpX, horizon);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // road surface
  const grad = ctx.createLinearGradient(0, horizon, 0, h);
  grad.addColorStop(0, "#0d1119");
  grad.addColorStop(1, "#05070c");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(leftX, horizon);
  ctx.lineTo(rightX, horizon);
  ctx.lineTo(rightX, h);
  ctx.lineTo(leftX, h);
  ctx.closePath();
  ctx.fill();

  // center dashes
  ctx.strokeStyle = "rgba(170, 195, 230, 0.6)";
  ctx.lineWidth = 3;
  for (let y = horizon; y < h; y += 46) {
    ctx.beginPath();
    ctx.moveTo(vpX, y);
    ctx.lineTo(vpX, Math.min(h, y + 16));
    ctx.stroke();
  }
}

function drawWetSurface(ctx, w, h) {
  const horizon = h * 0.45;
  const leftX = w * 0.2;
  const rightX = w * 0.8;

  // wet sheen: soft horizontal streaks on the asphalt
  for (let i = 0; i < 26; i++) {
    const x = leftX + Math.random() * (rightX - leftX);
    const y = horizon + Math.random() * (h - horizon);
    ctx.strokeStyle = "rgba(140, 180, 255, 0.05)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.random() * 70, y + 1);
    ctx.stroke();
  }

  // headlight reflection streaks on the road
  for (let i = 0; i < 10; i++) {
    const x = leftX + Math.random() * (rightX - leftX);
    const y = horizon + Math.random() * (h - horizon);
    ctx.strokeStyle = "rgba(255, 214, 150, 0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, Math.min(h, y + 2 + Math.random() * 10));
    ctx.stroke();
  }
}

function drawHeadlightReflections(ctx, w, h) {
  const horizon = h * 0.45;
  for (const side of [0.15, 0.85]) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255, 214, 150, 0)");
    g.addColorStop(1, "rgba(255, 214, 150, 0.28)");
    ctx.strokeStyle = g;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(w * side, 0);
    ctx.lineTo(w * (side + 0.2), horizon + (h - horizon) * 0.5);
    ctx.stroke();
  }
}

function drawRain(ctx, ws, w, h) {
  const span = h + 40;
  ctx.lineWidth = 1;
  for (const d of ws.rain.drops) {
    const travel = ws.time * d.speed;
    let y = mod(d.y - travel, span);
    const x = d.x * w;
    ctx.strokeStyle = "rgba(170, 205, 225, " + d.alpha.toFixed(2) + ")";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + d.speed * 0.2, y + d.len);
    ctx.stroke();
  }
}

function drawWipers(ctx, ws, w, h) {
  const horizon = h * 0.45;
  const r = Math.min(w, h - horizon) * 0.45;
  const phase = ws.time * 0.9;
  for (const side of [0.3, 0.7]) {
    const cx = w * side;
    const cy = horizon + r * 0.5;
    const start = -Math.PI / 2 + phase * 0.25;
    const end = start + Math.PI / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, end);
    ctx.strokeStyle = "rgba(220, 230, 255, 0.4)";
    ctx.lineWidth = 4;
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
  drawWetSurface(ctx, w, h);
  drawHeadlightReflections(ctx, w, h);
  drawRain(ctx, ws, w, h);
  if (ws.wiper.on) {
    drawWipers(ctx, ws, w, h);
  }
}
