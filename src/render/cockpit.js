const BUTTON_IDS = ["brake", "wiper", "rain"];

export function createTactileButton(id, label) {
  return { id, label, pressed: false, flashUntil: 0 };
}

export function createCockpit() {
  return {
    speed: 0,
    rpm: 0,
    fuel: 100,
    brakePressed: false,
    sway: 0,
    swayTarget: 0,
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

  if (brake) {
    // brake wins if both pedals are held
    const k = Math.min(1, dt * 6);
    cockpit.speed += (0 - cockpit.speed) * k;
  } else if (throttle) {
    const target = 40;
    const k = Math.min(1, dt * 4);
    cockpit.speed += (target - cockpit.speed) * k;
  } else {
    // coasting: drag bleeds speed off instead of holding it forever
    const k = Math.min(1, dt * 0.8);
    cockpit.speed += (0 - cockpit.speed) * k;
  }

  const rpmTarget = throttle
    ? (cockpit.speed / 40) * 2400
    : (cockpit.speed / 40) * 800;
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
  // upper semicircle (dome) from left (PI) over the top to right (2PI).
  // The previous -PI/2..PI/2 range drew the right-hand semicircle,
  // which looked like a sideways bracket with the needle at the top.
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
  ctx.lineWidth = 6;
  ctx.stroke();
  const endAngle = Math.PI + fraction * Math.PI;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI, endAngle);
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.stroke();
}

export function renderCockpit(ctx, cockpit) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;

  // Dashboard band along the bottom, drawn over the windshield scene.
  // The previous version filled the whole canvas with an opaque panel
  // (hiding the windshield pass drawn before it) and placed the third
  // button label below that panel's bottom edge.
  const bandH = Math.min(190, Math.max(120, h * 0.28));
  const bandY = h - bandH;

  ctx.fillStyle = "rgba(4, 6, 12, 0.88)";
  ctx.fillRect(0, bandY, w, bandH);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, bandY);
  ctx.lineTo(w, bandY);
  ctx.stroke();

  ctx.fillStyle = "#eaf1ff";
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText("cockpit", 24, bandY + 30);

  const gaugeY = bandY + Math.min(88, bandH * 0.46);
  const speedX = Math.max(110, w / 2 - 130);
  const rpmX = speedX + 120;
  const brakeX = rpmX + 110;

  // speed gauge, amber backlight
  drawHalfGauge(ctx, speedX, gaugeY, 44, Math.min(1, cockpit.speed / 40), "rgba(255, 184, 77, 0.9)");
  // rpm gauge, green backlight
  drawHalfGauge(ctx, rpmX, gaugeY, 44, Math.min(1, cockpit.rpm / 2400), "rgba(125, 255, 155, 0.9)");
  // brake lamp
  ctx.beginPath();
  ctx.arc(brakeX, gaugeY, 14, 0, Math.PI * 2);
  ctx.fillStyle = cockpit.brakePressed ? "rgba(255, 80, 80, 0.9)" : "rgba(255, 255, 255, 0.15)";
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
    ctx.fillStyle = "rgba(255, 184, 77, 0.9)";
    ctx.fill();
  }

  // tactile buttons as pills, inside the band on the right
  const buttonsX = Math.min(w - 140, Math.max(brakeX + 50, w * 0.72));
  let pillY = bandY + 28;
  for (const btn of cockpit.buttons) {
    roundRectPath(ctx, buttonsX, pillY, 124, 22, 11);
    ctx.fillStyle = btn.pressed ? "rgba(255, 184, 77, 0.45)" : "rgba(255, 255, 255, 0.08)";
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
