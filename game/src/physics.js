// Car physics for APEX MONSOON: arcade handling with real trade-offs. Braking
// early into a corner wins time; drifting (handbrake or hard steering at speed)
// bleeds speed but charges the boost meter; rain, dust and ice change grip; grass
// and runoff punish mistakes. Speeds are in world px/s; 1 px ≈ 0.45 km/h on the HUD.
import { nearestOnTrack, pointAt, TRACK_WIDTH } from './tracks.js';

export const PX_TO_KMH = 1.1;

/** Create a car state on the grid at track distance s with a lateral offset. */
export function createCarState(sampled, s, lateral, def, isPlayer) {
  const p = pointAt(sampled, s);
  const nx = Math.cos(p.angle + Math.PI / 2), ny = Math.sin(p.angle + Math.PI / 2);
  return {
    x: p.x + nx * lateral, y: p.y + ny * lateral, angle: p.angle,
    speed: 0, steer: 0, drift: false, drifting: false, boost: 0,
    boostMeter: 0, boosting: false, offTrack: false, sparks: [],
    trackIndex: 0, trackS: s, lap: 1, progress: s, finished: false,
    finishTime: 0, bestLap: 0, lapStart: 0, checkpoints: 0,
    def, isPlayer: !!isPlayer, wobble: Math.random() * 10,
  };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * Advance one car one fixed step. input: {throttle 0..1, brake 0..1, steer -1..1,
 * handbrake bool, boost bool}. Returns events: {driftStart, driftEnd, offTrack}.
 */
export function stepCar(car, input, sampled, gripScale, dt) {
  const def = car.def;
  const events = {};
  const near = nearestOnTrack(sampled, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.trackS = near.s;
  const halfRoad = TRACK_WIDTH / 2;
  const wasOff = car.offTrack;
  car.offTrack = near.dist > halfRoad + 8;
  if (car.offTrack && !wasOff) events.offTrack = true;

  // Steering: less authority at very high speed, more when drifting.
  const speedFactor = Math.min(1, Math.abs(car.speed) / 220);
  const steerAuthority = (2.6 - 1.5 * speedFactor) * (car.drifting ? 1.35 : 1);
  const targetSteer = input.steer * steerAuthority;
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 10);
  const grip = def.grip * gripScale * (car.offTrack ? 0.45 : 1);

  // Drift: handbrake, or hard steering above 140 px/s with a drift-friendly car.
  const wantDrift = input.handbrake || (Math.abs(input.steer) > 0.85 && car.speed > 150 && def.drift > 0.9);
  if (wantDrift && car.speed > 90 && !car.drifting) { car.drifting = true; events.driftStart = true; }
  if ((!wantDrift && car.speed < 70) || car.speed < 40) {
    if (car.drifting) events.driftEnd = true;
    car.drifting = false;
  }

  // Longitudinal: engine, brakes, drag, off-track drag, boost.
  const topSpeed = def.top * (car.boosting ? 1.22 : 1);
  const accel = def.accel * 340 * grip * (car.boosting ? 1.6 : 1);
  if (input.throttle > 0 && car.speed < topSpeed) car.speed += accel * input.throttle * dt * (1 - car.speed / (topSpeed * 1.35));
  if (input.brake > 0) car.speed -= 520 * input.brake * dt;
  if (input.throttle <= 0 && input.brake <= 0) car.speed -= 28 * dt * (car.speed > 0 ? 1 : -1);
  car.speed -= car.speed * (car.drifting ? 0.22 : 0.06) * dt;
  if (car.offTrack) car.speed -= car.speed * 0.9 * dt;
  if (car.speed < 0) car.speed = Math.max(car.speed, -60);
  if (Math.abs(car.speed) < 2 && input.throttle <= 0) car.speed = 0;

  // Boost: hold the boost key (or auto-fire at full meter for AI) to spend it.
  if (input.boost && car.boostMeter > 0.25 && !car.boosting) { car.boosting = true; }
  if (car.boosting) {
    car.boostMeter = Math.max(0, car.boostMeter - dt * 0.45);
    if (car.boostMeter <= 0) car.boosting = false;
  }
  if (car.drifting && car.speed > 90) car.boostMeter = Math.min(1, car.boostMeter + dt * 0.32);

  // Heading follows steering; drifting adds a slide angle that the car recovers from.
  const slide = car.drifting ? 0.55 : 1;
  car.angle += car.steer * (car.speed / 150) * dt * slide * grip;
  const dirX = Math.cos(car.angle), dirY = Math.sin(car.angle);
  let velX = dirX * car.speed, velY = dirY * car.speed;
  if (car.drifting) {
    // Rear steps out: velocity lags the heading, leaving a visible slide.
    const slideAngle = car.angle - car.steer * 0.28;
    velX = Math.cos(slideAngle) * car.speed;
    velY = Math.sin(slideAngle) * car.speed;
    if (Math.random() < 0.6) {
      car.sparks.push({ x: car.x - dirX * 18, y: car.y - dirY * 18, life: 0.35, max: 0.35 });
    }
  }
  car.x += velX * dt;
  car.y += velY * dt;
  car.sparks = car.sparks.filter((s) => (s.life -= dt) > 0);

  // Progress: laps are counted by the race module from trackS + checkpoints.
  car.progress = (car.lap - 1) * sampled.total + car.trackS;
  return events;
}

/** Resolve a soft bumper-car collision between two cars: push apart and trade
 * a little speed, conserving momentum so a pack never collapses to a crawl. */
export function collideCars(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 34;
  if (d <= 0 || d >= min) return;
  const nx = dx / d, ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const rel = (a.speed - b.speed) * 0.15;
  a.speed -= rel;
  b.speed += rel;
}

/** Format seconds as M:SS.mmm for lap times and results. */
export function formatTime(t) {
  if (!t || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export { wrapAngle };
