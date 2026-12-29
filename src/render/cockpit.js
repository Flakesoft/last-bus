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

  if (throttle) {
    const target = 40;
    const k = Math.min(1, dt * 4);
    cockpit.speed += (target - cockpit.speed) * k;
  } else if (brake) {
    const target = 0;
    const k = Math.min(1, dt * 6);
    cockpit.speed += (target - cockpit.speed) * k;
  }

  const rpmTarget = throttle ? (cockpit.speed / 40) * 2400 : 0;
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
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
  ctx.lineWidth = 6;
  ctx.stroke();
  const endAngle = -Math.PI / 2 + fraction * Math.PI;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, endAngle);
  ctx.strokeStyle = color;
  ctx.lineWidth = 6;
  ctx.stroke();
}

export function renderCockpit(ctx, cockpit) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;

  ctx.fillStyle = "rgba(4, 6, 12, 0.9)";
  ctx.fillRect(0, 0, w, h);

  roundRectPath(ctx, 24, 24, w - 48, h - 48, 18);
  ctx.fillStyle = "rgba(10, 14, 24, 0.85)";
  ctx.fill();

  ctx.fillStyle = "#eaf1ff";
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText("cockpit", 44, 58);

  // speed gauge, amber backlight
  drawHalfGauge(ctx, 120, 150, 44, Math.min(1, cockpit.speed / 40), "rgba(255, 184, 77, 0.9)");
  // rpm gauge, green backlight
  drawHalfGauge(ctx, 220, 150, 44, Math.min(1, cockpit.rpm / 2400), "rgba(125, 255, 155, 0.9)");
  // brake lamp
  ctx.beginPath();
  ctx.arc(300, 150, 14, 0, Math.PI * 2);
  ctx.fillStyle = cockpit.brakePressed ? "rgba(255, 80, 80, 0.9)" : "rgba(255, 255, 255, 0.15)";
  ctx.fill();

  // fuel bar
  roundRectPath(ctx, 44, h - 92, 200, 10, 5);
  ctx.fillStyle = "rgba(255, 255, 255, 0.15)";
  ctx.fill();
  const fuelW = Math.max(0, Math.min(200, Math.round((cockpit.fuel / 100) * 200)));
  roundRectPath(ctx, 44, h - 92, fuelW, 10, 5);
  ctx.fillStyle = "rgba(255, 184, 77, 0.9)";
  ctx.fill();

  // tactile buttons
  let y = h - 48;
  for (const btn of cockpit.buttons) {
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText(btn.label + (btn.pressed ? " (pressed)" : ""), 44, y);
    y += 18;
  }
}
