const BUTTON_IDS = ["brake", "wiper", "rain"];

export function createTactileButton(id, label) {
  return { id, label, pressed: false, flashUntil: 0 };
}

export const SPEEDO_MAX_KMH = 160; // gauge full-scale (not a speed limit)
// Lateral travel is confined to the bus's own carriageway (right of
// the centre median, which spans roughly -0.6..0.6 m): two lanes to
// switch between, barrier stops you crossing into oncoming traffic.
export const LANE_MIN_M = 0.9;
export const LANE_MAX_M = 3.9;

export function createCockpit() {
  return {
    speed: 0, // km/h, no governor: whatever the engine/drag balance gives
    rpm: 0,
    fuel: 100,
    brakePressed: false,
    sway: 0,
    swayTarget: 0,
    steer: 0, // -1 left .. 1 right, smoothed
    laneX: 1.7, // lateral position in own carriageway (inner lane centre)
    doorsTarget: 0, // 0 = closed, 1 = open (set by the stop logic in main)
    doorAmount: 0, // animated position of the door leaves
    buttons: BUTTON_IDS.map((id) => createTactileButton(id, id))
  };
}

export function pressButton(cockpit, id) {
  const btn = cockpit.buttons.find((b) => b.id === id);
  if (!btn) return false;
  btn.pressed = true;
  btn.flashUntil = performance.now() + 150;
  return true;
}

export function updateTactileFeedback(cockpit, now) {
  for (const btn of cockpit.buttons) {
    if (btn.pressed && now > btn.flashUntil) {
      btn.pressed = false;
    }
  }
}

export function updateCockpit(cockpit, dt, input) {
  const throttle = Boolean(input && input.throttle);
  const brake = Boolean(input && input.brake);
  const left = Boolean(input && input.left);
  const right = Boolean(input && input.right);

  // Longitudinal model in km/h per second. No speed governor: under
  // throttle the engine pulls hardest at low speed and the pull fades
  // as drag rises (balance point ~170 km/h, far past the dial). The
  // old model chased a hard 40 km/h target, which felt capped/slow.
  if (brake) {
    // brake wins if both pedals are held
    cockpit.speed = Math.max(0, cockpit.speed - 42 * dt);
  } else if (throttle) {
    const pull = 19 * Math.max(0, 1 - cockpit.speed / 175);
    cockpit.speed += pull * dt;
  } else {
    // coasting: engine braking + drag bleed speed off
    cockpit.speed = Math.max(0, cockpit.speed - (2.5 + cockpit.speed * 0.06) * dt);
  }

  // steering: smooth the input, lateral move scales with road speed
  // (you cannot change lanes standing still)
  const steerTarget = (right ? 1 : 0) - (left ? 1 : 0);
  cockpit.steer = (cockpit.steer ?? 0) + (steerTarget - (cockpit.steer ?? 0)) * Math.min(1, dt * 7);
  const speedMs = cockpit.speed / 3.6;
  cockpit.laneX = Math.max(
    LANE_MIN_M,
    Math.min(LANE_MAX_M, (cockpit.laneX ?? 1.7) + cockpit.steer * speedMs * dt * 0.22)
  );

  const rpmTarget = throttle
    ? Math.min(2600, 750 + cockpit.speed * 11)
    : cockpit.speed > 1
      ? Math.min(1500, 650 + cockpit.speed * 5)
      : 0;
  const rpmK = Math.min(1, dt * 5);
  cockpit.rpm += (rpmTarget - cockpit.rpm) * rpmK;

  cockpit.fuel = Math.max(0, cockpit.fuel - dt * (throttle ? 0.02 : 0));

  if (brake) {
    cockpit.brakePressed = true;
    cockpit.swayTarget = 1;
  } else {
    cockpit.brakePressed = false;
    cockpit.swayTarget = 0;
  }

  const swayK = Math.min(1, dt * 8);
  cockpit.sway += (cockpit.swayTarget - cockpit.sway) * swayK;

  // slide the door leaves toward their target (open at stops)
  const doorTarget = Math.max(0, Math.min(1, cockpit.doorsTarget ?? 0));
  const doorDelta = doorTarget - cockpit.doorAmount;
  const doorStep = dt * 0.9;
  cockpit.doorAmount += Math.max(-doorStep, Math.min(doorStep, doorDelta));
}

export function getCameraSway(cockpit) {
  return cockpit ? cockpit.sway : 0;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawHalfGauge(ctx, cx, cy, r, fraction, color) {
  fraction = Math.max(0, Math.min(1, fraction));
  // Instrument-style dial: thin track, tick marks, and a needle —
  // instead of the thick glowing progress-ring arcs, which read as
  // generic game/concept UI rather than a bus dashboard.
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.strokeStyle = "rgba(226, 232, 244, 0.55)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 4; i++) {
    const a = Math.PI + (i / 4) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
    ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.stroke();
  }

  const endAngle = Math.PI + fraction * Math.PI;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, endAngle);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // needle
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(endAngle) * (r - 10), cy + Math.sin(endAngle) * (r - 10));
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

// Bus interior framing the windshield view: header + rear-view
// mirror up top, A-pillars down the sides, and the passenger door
// on the right whose leaves slide apart at stops.
function drawInteriorFrame(ctx, w, bandY, cockpit) {
  const h = ctx.canvas.height;
  ctx.fillStyle = "rgba(8, 11, 18, 0.96)";

  // header across the top (thicker/deeper: the cab should enclose
  // the view, not frame it from a distance)
  ctx.fillRect(0, 0, w, 54);
  ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
  ctx.fillRect(0, 54, w, 1);

  // A-pillars, tapering toward the top corners
  ctx.fillStyle = "rgba(8, 11, 18, 0.96)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(72, 0);
  ctx.lineTo(158, bandY);
  ctx.lineTo(0, bandY + 30);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w - 72, 0);
  ctx.lineTo(w - 158, bandY);
  ctx.lineTo(w, bandY + 30);
  ctx.closePath();
  ctx.fill();
  // pillar inner edge highlights
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(72, 2);
  ctx.lineTo(158, bandY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w - 72, 2);
  ctx.lineTo(w - 158, bandY);
  ctx.stroke();

  // rear-view mirror hanging from the header
  const mirrorW = 190;
  const mirrorX = w / 2 - mirrorW / 2;
  ctx.fillStyle = "#0a0d14";
  ctx.fillRect(w / 2 - 3, 54, 6, 12);
  const mirrorGrad = ctx.createLinearGradient(mirrorX, 66, mirrorX, 118);
  mirrorGrad.addColorStop(0, "#232f47");
  mirrorGrad.addColorStop(1, "#141c2c");
  roundRectPath(ctx, mirrorX, 66, mirrorW, 52, 9);
  ctx.fillStyle = mirrorGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.stroke();
  ctx.strokeStyle = "rgba(220, 235, 255, 0.14)";
  ctx.beginPath();
  ctx.moveTo(mirrorX + 22, 112);
  ctx.lineTo(mirrorX + 76, 74);
  ctx.moveTo(mirrorX + 70, 114);
  ctx.lineTo(mirrorX + 116, 78);
  ctx.stroke();

  drawDoor(ctx, w, bandY, cockpit);
}

function drawDoor(ctx, w, bandY, cockpit) {
  const doorW = 132;
  const doorX = w - doorW - 14;
  const doorTop = 58;
  const doorBot = Math.max(doorTop + 60, bandY);
  const amount = Math.max(0, Math.min(1, cockpit.doorAmount ?? 0));
  const leafW = doorW / 2;
  const slide = amount * leafW * 0.92;

  // warm doorway revealed as the leaves part
  if (slide > 0.5) {
    const openX = doorX + leafW - slide;
    const openW = slide * 2;
    const glow = ctx.createLinearGradient(0, doorTop, 0, doorBot);
    glow.addColorStop(0, "#241a10");
    glow.addColorStop(1, "#40301a");
    ctx.fillStyle = glow;
    ctx.fillRect(openX, doorTop, openW, doorBot - doorTop);
    // step at the bottom of the doorway
    ctx.fillStyle = "rgba(255, 214, 150, 0.35)";
    ctx.fillRect(openX, doorBot - 8, openW, 3);
  }

  // the two leaves, slid outward by `slide`
  for (const side of [0, 1]) {
    const leafX = side === 0 ? doorX - slide : doorX + leafW + slide;
    ctx.fillStyle = "rgba(13, 18, 30, 0.94)";
    ctx.fillRect(leafX, doorTop, leafW, doorBot - doorTop);
    // leaf window
    ctx.fillStyle = "rgba(170, 205, 240, 0.10)";
    ctx.fillRect(leafX + 8, doorTop + 12, leafW - 16, (doorBot - doorTop) * 0.42);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 1;
    ctx.strokeRect(leafX + 0.5, doorTop + 0.5, leafW - 1, doorBot - doorTop - 1);
    // grab handle near the meeting edge
    const handleX = side === 0 ? leafX + leafW - 10 : leafX + 4;
    ctx.strokeStyle = "rgba(220, 230, 255, 0.4)";
    ctx.beginPath();
    ctx.moveTo(handleX, doorTop + (doorBot - doorTop) * 0.55);
    ctx.lineTo(handleX, doorTop + (doorBot - doorTop) * 0.72);
    ctx.stroke();
  }

  // indicator dot above the door: amber while moving/open, green shut
  const moving = Math.abs((cockpit.doorsTarget ?? 0) - amount) > 0.01;
  ctx.beginPath();
  ctx.arc(doorX + doorW / 2, doorTop - 10, 4, 0, Math.PI * 2);
  ctx.fillStyle = moving || amount > 0.01 ? "rgba(203, 164, 102, 0.95)" : "rgba(150, 176, 146, 0.85)";
  ctx.fill();
}

function drawSteeringWheel(ctx, cx, cy, r, rotation = 0) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "#11151f";
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 1.15, Math.PI * 1.85);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 2;
  ctx.stroke();
  // spokes + hub rotate with steering input
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.strokeStyle = "#1a2130";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-r + 4, 2);
  ctx.moveTo(0, 0);
  ctx.lineTo(r - 4, 2);
  ctx.moveTo(0, 0);
  ctx.lineTo(0, r - 4);
  ctx.stroke();
  // hub
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fillStyle = "#1b2231";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(203, 164, 102, 0.9)";
  ctx.fill();
  ctx.restore();
}

export function renderCockpit(ctx, cockpit) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;

  // Dashboard band along the bottom, drawn over the windshield scene.
  // The previous version filled the whole canvas with an opaque panel
  // (hiding the windshield pass drawn before it) and placed the third
  // button label below that panel's bottom edge.
  const bandH = Math.min(150, Math.max(110, h * 0.19));
  const bandY = h - bandH;

  // interior framing first, so the dashboard band overlaps its base
  drawInteriorFrame(ctx, w, bandY, cockpit);

  const dashGrad = ctx.createLinearGradient(0, bandY, 0, h);
  dashGrad.addColorStop(0, "rgba(16, 20, 29, 0.92)");
  dashGrad.addColorStop(0.25, "rgba(9, 12, 19, 0.9)");
  dashGrad.addColorStop(1, "rgba(5, 7, 11, 0.94)");
  ctx.fillStyle = dashGrad;
  ctx.fillRect(0, bandY, w, bandH);
  // padded dash brow: a lighter strip along the top edge of the band
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  ctx.fillRect(0, bandY, w, 10);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, bandY);
  ctx.lineTo(w, bandY);
  ctx.stroke();

  ctx.fillStyle = "#eaf1ff";
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText("cockpit", 24, bandY + 30);

  // dash vent with slats, left of the wheel
  roundRectPath(ctx, 24, bandY + 44, 104, 32, 6);
  ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
  for (let i = 0; i < 3; i++) {
    const ventY = bandY + 52 + i * 8;
    ctx.beginPath();
    ctx.moveTo(32, ventY);
    ctx.lineTo(120, ventY);
    ctx.stroke();
  }

  const gaugeY = bandY + Math.min(88, bandH * 0.46);
  const speedX = Math.max(110, w / 2 - 130);
  const rpmX = speedX + 120;
  const brakeX = rpmX + 110;

  // instrument cluster backing panel behind the gauges
  roundRectPath(ctx, speedX - 68, gaugeY - 60, brakeX - speedX + 112, 98, 14);
  ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // steering wheel, left of the cluster, rising from behind the dash
  drawSteeringWheel(ctx, Math.max(120, speedX - 190), bandY + 80, 64, (cockpit.steer ?? 0) * 0.9);

  // speed gauge, warm cream dial (full-scale is the dial, not a limit)
  drawHalfGauge(ctx, speedX, gaugeY, 44, Math.min(1, cockpit.speed / SPEEDO_MAX_KMH), "rgba(203, 164, 102, 0.95)");
  // rpm gauge, muted sage dial
  drawHalfGauge(ctx, rpmX, gaugeY, 44, Math.min(1, cockpit.rpm / 2400), "rgba(150, 176, 146, 0.95)");
  // brake lamp
  ctx.beginPath();
  ctx.arc(brakeX, gaugeY, 14, 0, Math.PI * 2);
  ctx.fillStyle = cockpit.brakePressed ? "rgba(194, 96, 84, 0.95)" : "rgba(255, 255, 255, 0.15)";
  ctx.fill();

  // value labels under the gauges/lamp (previously unlabelled arcs)
  ctx.textAlign = "center";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillStyle = "#eaf1ff";
  ctx.fillText(Math.round(cockpit.speed) + " km/h", speedX, gaugeY + 20);
  ctx.fillText(Math.round(cockpit.rpm) + " rpm", rpmX, gaugeY + 20);
  ctx.fillStyle = "rgba(234, 241, 255, 0.75)";
  ctx.fillText("brake", brakeX, gaugeY + 20);
  ctx.textAlign = "left";

  // fuel bar, under the gauges
  const fuelX = speedX - 44;
  const fuelY = h - 26;
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillStyle = "rgba(234, 241, 255, 0.75)";
  ctx.fillText("fuel", Math.max(8, fuelX - 36), fuelY + 9);
  roundRectPath(ctx, fuelX, fuelY, 200, 10, 5);
  ctx.fillStyle = "rgba(255, 255, 255, 0.15)";
  ctx.fill();
  const fuelW = Math.max(0, Math.min(200, Math.round((cockpit.fuel / 100) * 200)));
  if (fuelW > 0) {
    roundRectPath(ctx, fuelX, fuelY, Math.max(fuelW, 10), 10, 5);
    ctx.fillStyle = "rgba(203, 164, 102, 0.9)";
    ctx.fill();
  }

  // tactile buttons as pills, inside the band on the right
  const buttonsX = Math.min(w - 140, Math.max(brakeX + 50, w * 0.72));
  let pillY = bandY + 28;
  for (const btn of cockpit.buttons) {
    roundRectPath(ctx, buttonsX, pillY, 124, 22, 3);
    ctx.fillStyle = btn.pressed ? "rgba(203, 164, 102, 0.4)" : "rgba(255, 255, 255, 0.08)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = "#eaf1ff";
    ctx.fillText(btn.label + (btn.pressed ? " (pressed)" : ""), buttonsX + 10, pillY + 15);
    pillY += 30;
  }
}
