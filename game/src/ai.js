// Rival AI for APEX MONSOON. Each rival chases a point ahead on the centreline
// with its own lateral offset and skill, brakes for corners by reading the
// curvature ahead, drifts through hairpins when its car likes it, and gets a
// gentle rubber-band so the field stays close for a whole race.
import { pointAt, TRACK_WIDTH } from './tracks.js';

/** Per-rival brain: skill 0..1, a fixed racing-line offset and a wobble phase. */
export function createBrain(skill, index) {
  return {
    skill: 0.72 + skill * 0.26,
    offset: (Math.sin(index * 2.399) * 0.6) * (TRACK_WIDTH / 2 - 26),
    phase: index * 1.7,
    targetSpeed: 0,
  };
}

/** Decide one rival's inputs for this step. race: {sampled, playerProgress}. */
export function driveAI(car, brain, race, dt, time) {
  const { sampled } = race;
  const look = 90 + car.speed * 0.55;
  const target = pointAt(sampled, car.trackS + look);
  const near = pointAt(sampled, car.trackS + 30);
  // Lateral offset: drift toward the inside of the coming corner.
  const corner = target.curvAhead || 0;
  const inside = corner > 0.04 ? -1 : corner < -0.04 ? 1 : 0;
  const lateral = brain.offset * 0.7 + inside * 18;
  const nx = Math.cos(target.angle + Math.PI / 2), ny = Math.sin(target.angle + Math.PI / 2);
  const tx = target.x + nx * lateral, ty = target.y + ny * lateral;
  const want = Math.atan2(ty - car.y, tx - car.x);
  let steer = want - car.angle;
  while (steer > Math.PI) steer -= 2 * Math.PI;
  while (steer < -Math.PI) steer += 2 * Math.PI;
  steer = Math.max(-1, Math.min(1, steer * 2.2));

  // Corner speed: read curvature ahead; brake early, accelerate out.
  const curv = Math.abs(target.curvAhead || 0) + Math.abs(pointAt(sampled, car.trackS + 420).curvAhead || 0) * 0.6;
  let cornerSpeed = 235;
  if (curv > 0.10) cornerSpeed = 150;
  else if (curv > 0.06) cornerSpeed = 185;
  else if (curv > 0.03) cornerSpeed = 210;
  const base = car.def.top * brain.skill;
  let wantSpeed = Math.min(base, cornerSpeed);
  // Rubber-band: a rival far behind the player gets a nudge, one far ahead eases off.
  const gap = race.playerProgress - car.progress;
  if (gap > 500) wantSpeed *= 1.05;
  else if (gap < -700) wantSpeed *= 0.96;
  // Small human wobble so rivals do not look like trains.
  wantSpeed *= 1 + Math.sin(time * 0.7 + brain.phase) * 0.02;

  const input = { throttle: 0, brake: 0, steer, handbrake: false, boost: false };
  if (car.speed < wantSpeed) input.throttle = 1;
  else if (car.speed > wantSpeed + 25) input.brake = 0.55;
  else input.throttle = 0.35;
  // Hairpin drift: a drift-friendly rival slides the tightest corners.
  if (curv > 0.12 && car.def.drift > 1.0 && car.speed > 150) input.handbrake = true;
  // Spend a full boost meter on a straight when behind.
  if (car.boostMeter > 0.95 && curv < 0.02 && gap > 150) input.boost = true;
  void dt; void near;
  return input;
}
