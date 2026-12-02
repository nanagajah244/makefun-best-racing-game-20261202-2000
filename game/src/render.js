// Canvas renderer for APEX MONSOON. One canvas, north-up camera following the
// player: the track ribbon, kerbs and start/finish line, distinct car
// silhouettes, drift smoke and sparks, weather (rain / snow / dust / night
// headlights), the HUD (lap, speed, position, boost, minimap, times) and the
// menu / results screens. HUD text is drawn big and high-contrast so the race
// reads at a glance on a shrunken contact sheet.
import { TRACKS, TRACK_WIDTH, LAPS, pointAt } from './tracks.js';
import { CARS } from './cars.js';
import { formatTime, PX_TO_KMH } from './physics.js';

const TAU = Math.PI * 2;

export const SCREEN_MENU = 'menu';
export const SCREEN_RACE = 'race';
export const SCREEN_RESULTS = 'results';
export const SCREEN_PAUSED = 'paused';

/** Deterministic scatter for trackside decoration (seeded by track index). */
function scatter(seed, n) {
  let a = seed * 2654435761 >>> 0;
  const out = [];
  for (let i = 0; i < n; i++) {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    out.push(((t ^ (t >>> 14)) >>> 0) / 4294967296);
  }
  return out;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const ui = { buttons: [], hover: { x: -1, y: -1 } };
  let W = 1280, H = 720;
  let rainDrops = [];
  for (let i = 0; i < 130; i++) rainDrops.push({ x: Math.random(), y: Math.random(), l: 10 + Math.random() * 14, s: 500 + Math.random() * 300 });

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = canvas.clientWidth || window.innerWidth;
    H = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** Draw one car from above: body, nose, spoiler, windows, number. */
  function drawCar(car, ghost = false) {
    const def = car.def;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    ctx.globalAlpha = ghost ? 0.35 : 1;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(-def.len / 2 + 3, -def.wid / 2 + 4, def.len, def.wid, 7);
    ctx.fill();
    // Body.
    const grad = ctx.createLinearGradient(0, -def.wid / 2, 0, def.wid / 2);
    grad.addColorStop(0, def.color); grad.addColorStop(1, def.dark);
    ctx.fillStyle = grad;
    if (def.nose === 'sharp') {
      ctx.beginPath();
      ctx.moveTo(-def.len / 2, -def.wid / 2 + 3);
      ctx.lineTo(def.len / 2 - 8, -def.wid / 2);
      ctx.lineTo(def.len / 2, 0);
      ctx.lineTo(def.len / 2 - 8, def.wid / 2);
      ctx.lineTo(-def.len / 2, def.wid / 2 - 3);
      ctx.quadraticCurveTo(-def.len / 2 - 4, 0, -def.len / 2, -def.wid / 2 + 3);
      ctx.closePath(); ctx.fill();
    } else if (def.nose === 'flat') {
      roundRect(-def.len / 2, -def.wid / 2, def.len, def.wid, 5); ctx.fill();
    } else {
      roundRect(-def.len / 2, -def.wid / 2, def.len, def.wid, 10); ctx.fill();
    }
    // Cabin + windshield.
    ctx.fillStyle = 'rgba(10,16,28,0.85)';
    roundRect(-def.len * 0.12, -def.wid / 2 + 4, def.len * 0.34, def.wid - 8, 5); ctx.fill();
    ctx.fillStyle = 'rgba(140,220,255,0.5)';
    ctx.fillRect(def.len * 0.2, -def.wid / 2 + 6, 4, def.wid - 12);
    // Spoiler by type.
    ctx.fillStyle = def.dark;
    if (def.spoiler === 'wing') ctx.fillRect(-def.len / 2 - 2, -def.wid / 2 - 2, 5, def.wid + 4);
    else if (def.spoiler === 'duck') { ctx.fillRect(-def.len / 2, -def.wid / 2 - 1, 7, 3); ctx.fillRect(-def.len / 2, def.wid / 2 - 2, 7, 3); }
    else if (def.spoiler === 'rack') ctx.fillRect(-def.len / 2, -def.wid / 2 + 2, 6, def.wid - 4);
    // Headlights + taillights.
    ctx.fillStyle = '#fff8c0';
    ctx.fillRect(def.len / 2 - 2, -def.wid / 2 + 3, 3, 4);
    ctx.fillRect(def.len / 2 - 2, def.wid / 2 - 7, 3, 4);
    ctx.fillStyle = '#ff2d55';
    ctx.fillRect(-def.len / 2, -def.wid / 2 + 3, 3, 4);
    ctx.fillRect(-def.len / 2, def.wid / 2 - 7, 3, 4);
    // Drift smoke puffs behind the rear wheels.
    ctx.restore();
    for (const s of car.sparks || []) {
      ctx.fillStyle = `rgba(255,180,60,${(s.life / s.max) * 0.9})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, TAU); ctx.fill();
    }
    if (car.drifting) {
      ctx.fillStyle = 'rgba(220,220,220,0.35)';
      ctx.beginPath(); ctx.arc(car.x - Math.cos(car.angle) * 20, car.y - Math.sin(car.angle) * 20, 12 + Math.random() * 6, 0, TAU); ctx.fill();
    }
  }

  /** The track ribbon with kerbs, centre dashes and the checkered start line. */
  function drawTrack(race) {
    const { sampled, track } = race;
    const pts = sampled.pts;
    // Trackside decoration: seeded dots (trees / buildings / dunes).
    const deco = scatter(track.name.length * 7 + 3, 90);
    for (let i = 0; i < 90; i++) {
      const px = deco[i * 1 % 90] * 2600 - 100, py = deco[(i * 7 + 13) % 90] * 1800 - 100;
      ctx.fillStyle = track.weather === 'snow' ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.arc(px, py, 8 + deco[(i * 3) % 90] * 22, 0, TAU); ctx.fill();
    }
    // Asphalt ribbon.
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = TRACK_WIDTH; ctx.stroke();
    ctx.strokeStyle = '#4a4f5c'; ctx.lineWidth = TRACK_WIDTH - 14; ctx.stroke();
    // Edge lines.
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = '#2c2f38'; ctx.lineWidth = TRACK_WIDTH - 8; ctx.stroke();
    // Centre dashes.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);
    // Red/white kerbs on the edges of the tightest corners.
    for (let i = 0; i < pts.length; i += 16) {
      if (Math.abs(sampled.curv[i]) < 0.09) continue;
      const p = pts[i], q = pts[(i + 8) % pts.length];
      const ang = Math.atan2(q.y - p.y, q.x - p.x);
      const nx = Math.cos(ang + Math.PI / 2), ny = Math.sin(ang + Math.PI / 2);
      const half = TRACK_WIDTH / 2 - 6;
      ctx.strokeStyle = (Math.floor(i / 16) % 2 === 0) ? '#e5484d' : '#f5f5f5';
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(p.x + nx * half, p.y + ny * half); ctx.lineTo(q.x + nx * half, q.y + ny * half); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - nx * half, p.y - ny * half); ctx.lineTo(q.x - nx * half, q.y - ny * half); ctx.stroke();
    }
    // Start / finish: checkered band across the road at s = 0.
    const s0 = pointAt(sampled, 0);
    const nx = Math.cos(s0.angle + Math.PI / 2), ny = Math.sin(s0.angle + Math.PI / 2);
    for (let k = -5; k < 5; k++) {
      for (let r = 0; r < 2; r++) {
        ctx.fillStyle = (k + r) % 2 === 0 ? '#111' : '#fff';
        ctx.fillRect(s0.x + nx * k * 11 - 5 + Math.cos(s0.angle) * r * 10, s0.y + ny * k * 11 - 5 + Math.sin(s0.angle) * r * 10, 11, 11);
      }
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('START / FINISH', s0.x + nx * 95, s0.y + ny * 95);
  }

  /** Minimap: whole track, dots for every car, player ringed. */
  function drawMinimap(race) {
    const mw = 210, mh = 140, mx = W - mw - 16, my = H - mh - 16;
    ctx.fillStyle = 'rgba(5,8,16,0.72)';
    roundRect(mx - 8, my - 8, mw + 16, mh + 16, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    const sx = mw / 2500, sy = mh / 1700;
    ctx.save();
    ctx.translate(mx, my);
    ctx.beginPath();
    race.sampled.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x * sx, p.y * sy) : ctx.lineTo(p.x * sx, p.y * sy)));
    ctx.closePath();
    ctx.strokeStyle = '#8e8e93'; ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = '#e5e5ea'; ctx.lineWidth = 2; ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.isPlayer ? '#ffd60a' : car.def.color;
      ctx.beginPath(); ctx.arc(car.x * sx, car.y * sy, car.isPlayer ? 5 : 3.5, 0, TAU); ctx.fill();
      if (car.isPlayer) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    }
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(race.track.name, mx, my - 14 + 8 - 8);
  }

  /** HUD: lap, position, speed, boost, times — big, high-contrast, off the road. */
  function drawHUD(race) {
    const p = race.player;
    const pos = p.position || 13;
    // Top-left: lap + track.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(5,8,16,0.78)';
    roundRect(14, 12, 250, 64, 10); ctx.fill();
    ctx.fillStyle = '#ffd60a'; ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`LAP ${Math.min(p.lap, LAPS)}/${LAPS}`, 28, 40);
    ctx.fillStyle = '#fff'; ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(race.track.name, 28, 62);
    // Top-centre: position.
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(5,8,16,0.78)';
    roundRect(W / 2 - 70, 12, 140, 64, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(`P${pos}`, W / 2, 48);
    ctx.fillStyle = '#aeb4c0'; ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(`OF ${race.cars.length}`, W / 2, 66);
    // Top-right: speed + boost.
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(5,8,16,0.78)';
    roundRect(W - 264, 12, 250, 80, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(`${Math.round(Math.abs(p.speed) * PX_TO_KMH)}`, W - 92, 44);
    ctx.fillStyle = '#aeb4c0'; ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('km/h', W - 30, 42);
    // Boost meter: label above the bar, bar below it.
    ctx.fillStyle = '#222'; roundRect(W - 250, 66, 120, 9, 4); ctx.fill();
    ctx.fillStyle = p.boostMeter > 0.95 ? '#ffd60a' : '#0a84ff';
    roundRect(W - 250, 66, 120 * p.boostMeter, 9, 4); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(p.boostMeter > 0.95 ? 'BOOST READY — SHIFT' : 'BOOST', W - 250, 60);
    // Bottom-left: lap times.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(5,8,16,0.72)';
    roundRect(14, H - 92, 250, 78, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(`TIME  ${formatTime(race.raceTime)}`, 28, H - 66);
    ctx.fillStyle = '#aeb4c0';
    ctx.fillText(`LAST  ${formatTime(race.lastLap)}`, 28, H - 44);
    ctx.fillText(`BEST  ${formatTime(race.bestLap)}`, 28, H - 24);
    // Weather + mode tag bottom-centre.
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(5,8,16,0.6)';
    roundRect(W / 2 - 130, H - 40, 260, 26, 13); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText(`${race.track.weather.toUpperCase()} · GRIP ${(race.track.grip * 100) | 0}% · ${race.mode === 'trial' ? 'TIME TRIAL' : race.mode === 'champ' ? 'CHAMPIONSHIP' : 'RACE'}`, W / 2, H - 22);
    // Message banner.
    if (race.messageT > 0 && race.message) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillText(race.message, W / 2 + 3, 168 + 3);
      ctx.fillStyle = '#ffd60a';
      ctx.fillText(race.message, W / 2, 168);
    }
    // Countdown.
    if (race.state === 'countdown') {
      const n = Math.ceil(race.countdown);
      ctx.textAlign = 'center';
      ctx.font = 'bold 120px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillText(n > 0 ? String(n) : 'GO!', W / 2 + 4, H / 2 + 44);
      ctx.fillStyle = n > 0 ? '#fff' : '#30d158';
      ctx.fillText(n > 0 ? String(n) : 'GO!', W / 2, H / 2 + 40);
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText('Hold W / ↑ to launch — brake early, drift the hairpins', W / 2, H / 2 + 84);
    }
    drawMinimap(race);
  }

  /** Weather overlays: rain streaks, snow, dust haze, night darkness + headlights. */
  function drawWeather(race, time) {
    const w = race.track.weather;
    if (w === 'rain') {
      ctx.strokeStyle = 'rgba(180,210,255,0.4)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (const d of rainDrops) {
        const x = ((d.x * W + time * 60) % (W + 40)) - 20;
        const y = (d.y * H + time * d.s) % H;
        ctx.moveTo(x, y); ctx.lineTo(x - 4, y + d.l);
      }
      ctx.stroke();
    } else if (w === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      for (const d of rainDrops) {
        const x = (d.x * W + Math.sin(time + d.y * 9) * 24) % W;
        const y = (d.y * H + time * d.s * 0.4) % H;
        ctx.fillRect(x, y, 3, 3);
      }
    } else if (w === 'dust') {
      ctx.fillStyle = 'rgba(214,164,90,0.10)';
      ctx.fillRect(0, 0, W, H);
    }
    if (w === 'night' || w === 'rain') {
      // Darkness with a lit pool around the player (headlight cone).
      const px = W / 2, py = H / 2;
      const dark = ctx.createRadialGradient(px, py, 140, px, py, 620);
      dark.addColorStop(0, 'rgba(4,6,16,0)');
      dark.addColorStop(1, 'rgba(4,6,16,0.55)');
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, W, H);
    }
  }

  /** Speed lines at high speed, vignette for feel. */
  function drawSpeedFeel(race) {
    const p = race.player;
    const v = Math.min(1, Math.abs(p.speed) / p.def.top);
    if (v > 0.85) {
      ctx.strokeStyle = `rgba(255,255,255,${(v - 0.85) * 2.2})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + race.time * 0.4;
        const r0 = 400 + (i % 2) * 50, r1 = r0 + 30;
        ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0);
        ctx.lineTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1);
      }
      ctx.stroke();
    }
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.85);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  function button(x, y, w, h, label, opts = {}) {
    const hover = ui.hover.x >= x && ui.hover.x <= x + w && ui.hover.y >= y && ui.hover.y <= y + h;
    ctx.fillStyle = opts.selected ? '#ffd60a' : hover ? '#2c3140' : 'rgba(10,14,24,0.85)';
    roundRect(x, y, w, h, 10); ctx.fill();
    ctx.strokeStyle = opts.selected ? '#ffd60a' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = opts.selected ? 3 : 1.5; ctx.stroke();
    ctx.fillStyle = opts.selected ? '#111' : '#fff';
    ctx.font = opts.small ? '600 13px system-ui, sans-serif' : 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h / 2 + 6);
    if (opts.sub) {
      ctx.fillStyle = opts.selected ? '#333' : '#aeb4c0';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(opts.sub, x + w / 2, y + h - 10);
    }
    const rect = { x, y, w, h, action: opts.action, data: opts.data };
    ui.buttons.push(rect);
    return rect;
  }

  function drawMenu(state) {
    ui.buttons = [];
    ctx.fillStyle = '#0b1026';
    ctx.fillRect(0, 0, W, H);
    // Neon skyline silhouette.
    ctx.fillStyle = '#10182e';
    for (let i = 0; i < 24; i++) {
      const bw = 40 + ((i * 53) % 60), bh = 90 + ((i * 97) % 190);
      ctx.fillRect(i * 56, H - bh, bw, bh);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,214,10,0.5)' : '#10182e';
      for (let wy = 0; wy < 4; wy++) ctx.fillRect(i * 56 + 8, H - bh + 12 + wy * 22, 8, 10);
      ctx.fillStyle = '#10182e';
    }
    ctx.fillStyle = 'rgba(10,132,255,0.16)';
    ctx.fillRect(0, H - 130, W, 130);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd60a'; ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillText('APEX MONSOON', 40, 84);
    ctx.fillStyle = '#fff'; ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText('Night-street circuit racer — 6 tracks · 8 cars · 12 rivals · 5 laps · drift boost · changing weather', 40, 116);
    ctx.fillStyle = '#aeb4c0'; ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText('W / ↑ accelerate · S / ↓ brake · A D / ← → steer · SPACE drift · SHIFT boost · P pause · M mute', 40, 142);

    // Car select.
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText('PICK YOUR CAR', 40, 182);
    CARS.forEach((car, i) => {
      const x = 40 + (i % 4) * 190, y = 194 + Math.floor(i / 4) * 62;
      button(x, y, 178, 52, car.name, { selected: state.carIndex === i, sub: `TOP ${Math.round(car.top * PX_TO_KMH)} km/h · GRIP ${car.grip.toFixed(2)}`, action: 'car', data: i, small: true });
      ctx.fillStyle = car.color;
      ctx.fillRect(x + 10, y + 8, 14, 14);
    });
    // Track select.
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText('PICK YOUR TRACK', 40, 348);
    TRACKS.forEach((t, i) => {
      const x = 40 + (i % 3) * 252, y = 360 + Math.floor(i / 3) * 62;
      button(x, y, 240, 52, t.name, { selected: state.trackIndex === i, sub: `${t.weather} · grip ${(t.grip * 100) | 0}%`, action: 'track', data: i, small: true });
    });
    // Modes.
    button(40, 500, 240, 56, '🏁 RACE — 5 LAPS', { action: 'race', sub: '12 rivals · championship points' });
    button(300, 500, 240, 56, '⏱ TIME TRIAL', { action: 'trial', sub: 'solo · ghost of your best lap' });
    button(560, 500, 240, 56, '🏆 CHAMPIONSHIP', { action: 'champ', sub: '6 races · ladder · medals' });
    // Standings / bests.
    ctx.fillStyle = 'rgba(10,14,24,0.85)';
    roundRect(840, 500, 400, 190, 10); ctx.fill();
    ctx.fillStyle = '#ffd60a'; ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('CHAMPIONSHIP STANDINGS', 858, 528);
    ctx.fillStyle = '#fff'; ctx.font = '600 13px system-ui, sans-serif';
    const standings = state.standings || [];
    if (standings.length === 0) ctx.fillText('No races yet — win points across 6 tracks.', 858, 556);
    standings.slice(0, 6).forEach((s, i) => {
      ctx.fillStyle = i === 0 ? '#ffd60a' : '#fff';
      ctx.fillText(`${i + 1}. ${s.name} — ${s.points} pts`, 858, 556 + i * 20);
    });
    ctx.fillStyle = '#aeb4c0';
    ctx.fillText('Best laps are saved per track. Ghosts replay', 858, 556 + 6 * 20);
    ctx.fillText('your fastest lap in Time Trial.', 858, 556 + 7 * 20);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8e8e93'; ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText('APEX MONSOON — an original game. No real cars, tracks or music are copied.', 40, H - 14);
  }

  function drawResults(race, state) {
    ui.buttons = [];
    ctx.fillStyle = 'rgba(5,8,16,0.92)';
    ctx.fillRect(0, 0, W, H);
    const p = race.player;
    const pos = p.position || 13;
    ctx.textAlign = 'center';
    ctx.fillStyle = pos === 1 ? '#ffd60a' : '#fff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText(pos === 1 ? '🏆 YOU WIN!' : `P${pos} — RACE COMPLETE`, W / 2, 92);
    ctx.fillStyle = '#aeb4c0'; ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText(`${race.track.name} · ${race.mode === 'champ' ? 'CHAMPIONSHIP ROUND' : '5 LAPS'} · TOTAL ${formatTime(p.finishTime || race.raceTime)} · BEST LAP ${formatTime(race.bestLap)}`, W / 2, 126);
    // Results table.
    const rows = [...race.results].sort((a, b) => a.time - b.time);
    const tableW = 640, x0 = W / 2 - tableW / 2, y0 = 160;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRect(x0 - 12, y0 - 8, tableW + 24, Math.min(rows.length, 13) * 30 + 24, 10); ctx.fill();
    ctx.textAlign = 'left';
    rows.slice(0, 13).forEach((r, i) => {
      const y = y0 + 18 + i * 30;
      ctx.fillStyle = r.isPlayer ? '#ffd60a' : '#fff';
      ctx.font = r.isPlayer ? 'bold 16px system-ui, sans-serif' : '600 15px system-ui, sans-serif';
      ctx.fillText(`${i + 1}.`, x0, y);
      ctx.fillStyle = r.color; ctx.fillRect(x0 + 34, y - 12, 14, 14);
      ctx.fillStyle = r.isPlayer ? '#ffd60a' : '#fff';
      ctx.fillText(`${r.name}  ·  ${r.car}`, x0 + 58, y);
      ctx.textAlign = 'right';
      ctx.fillText(formatTime(r.time), x0 + tableW, y);
      ctx.textAlign = 'left';
    });
    button(W / 2 - 330, H - 96, 200, 52, '↻ REMATCH', { action: 'rematch' });
    button(W / 2 - 100, H - 96, 200, 52, '▶ NEXT RACE', { action: 'next' });
    button(W / 2 + 130, H - 96, 200, 52, 'MENU', { action: 'menu' });
    void state;
  }

  function render(state) {
    resize();
    ui.buttons = [];
    if (state.screen === SCREEN_MENU) { drawMenu(state); return; }
    const race = state.race;
    if (!race) return;
    if (state.screen === SCREEN_RESULTS) { drawResults(race, state); return; }
    // Race camera: follow the player, north-up. Ground fills the screen first
    // (in screen space, before the camera transform moves the world).
    const p = race.player;
    ctx.fillStyle = race.track.ground;
    ctx.fillRect(0, 0, W, H);
    const camX = p.x - W / 2, camY = p.y - H / 2;
    ctx.save();
    ctx.translate(-camX, -camY);
    drawTrack(race);
    // Ghost trail (time trial).
    if (race.ghostTrail && race.ghostTrail.length > 1) {
      ctx.strokeStyle = 'rgba(100,210,255,0.5)'; ctx.lineWidth = 3;
      ctx.beginPath();
      race.ghostTrail.forEach((g, i) => (i === 0 ? ctx.moveTo(g.x, g.y) : ctx.lineTo(g.x, g.y)));
      ctx.stroke();
    }
    // Rivals behind, player on top.
    const sorted = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of sorted) drawCar(car);
    ctx.restore();
    drawWeather(race, race.time);
    drawSpeedFeel(race);
    drawHUD(race);
    if (state.screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(5,8,16,0.7)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff'; ctx.font = 'bold 48px system-ui, sans-serif';
      ctx.fillText('PAUSED', W / 2, H / 2 - 10);
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.fillText('P to resume · R to restart · ESC for menu', W / 2, H / 2 + 30);
    }
  }

  return { render, ui, getSize: () => ({ W, H }) };
}
