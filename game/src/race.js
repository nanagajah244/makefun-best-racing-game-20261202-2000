// Race orchestration for APEX MONSOON: grid, countdown, laps, checkpoints,
// positions, finish order, championship points and the time-trial ghost.
// The race is the single source of truth the renderer and HUD read.
import { TRACKS, sampleTrack, pointAt, LAPS } from './tracks.js';
import { CARS, RIVALS, CHAMP_POINTS } from './cars.js';
import { createCarState, stepCar, collideCars } from './physics.js';
import { createBrain, driveAI } from './ai.js';

export const RACE_LAPS = LAPS;

/** Seeded RNG (mulberry32) so staged screenshots are reproducible. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Start a race. mode: 'race' (5 laps, 12 rivals), 'trial' (solo + ghost) or
 * 'champ' (one round of the 6-race championship ladder).
 */
export function createRace(trackIndex, carIndex, mode = 'race', seed = 1) {
  const track = TRACKS[trackIndex % TRACKS.length];
  const sampled = sampleTrack(track);
  const random = rng(seed * 7919 + trackIndex * 131 + carIndex * 17);
  const cars = [];
  const grid = [];
  // Grid: staggered two-abreast, 80 px rows so the pack can sort itself out,
  // player starts 13th (last) for the comeback.
  for (let i = 0; i < 13; i++) {
    const row = Math.floor(i / 2), col = i % 2;
    const s = sampled.total - 40 - row * 80;
    const lateral = col === 0 ? -26 : 26;
    grid.push({ s, lateral });
  }
  const playerDef = CARS[carIndex % CARS.length];
  const player = createCarState(sampled, grid[12].s, grid[12].lateral, playerDef, true);
  player.name = 'YOU';
  player.prevS = player.trackS;
  cars.push(player);
  const brains = [];
  RIVALS.forEach((rival, i) => {
    const def = CARS[rival.car % CARS.length];
    const car = createCarState(sampled, grid[i].s, grid[i].lateral, def, false);
    car.name = rival.name;
    car.prevS = car.trackS;
    car.skill = 0.8 + random() * 0.2;
    cars.push(car);
    brains.push(createBrain(car.skill, i));
  });
  const race = {
    track, sampled, mode, cars, player, brains,
    state: 'countdown', countdown: 3.2, time: 0, raceTime: 0,
    results: [], finishedCount: 0, message: '', messageT: 0,
    lapTimes: [], ghost: null, ghostTrail: [], ghostIndex: 0,
    bestLap: 0, lastLap: 0, checkpoints: 0, finalLapAnnounced: false,
    positions: cars.map((_, i) => i + 1),
  };
  return race;
}

/** One fixed step of the race. input is the player's control state. */
export function stepRace(race, input, dt) {
  race.time += dt;
  if (race.state === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.state = 'racing';
      race.raceTime = 0;
      race.player.lapStart = 0;
      race.cars.forEach((c) => { c.lapStart = 0; });
      race.message = 'GO!'; race.messageT = 1.2;
    }
    return;
  }
  if (race.state !== 'racing') return;
  race.raceTime += dt;
  const gripScale = race.track.grip;
  // Player.
  const pEvents = stepCar(race.player, input, race.sampled, gripScale, dt);
  if (pEvents.driftStart) { race.message = 'DRIFT!'; race.messageT = 0.7; }
  // Rivals.
  race.cars.forEach((car, idx) => {
    if (idx === 0 || car.finished) return;
    const brain = race.brains[idx - 1];
    const ai = driveAI(car, brain, { sampled: race.sampled, playerProgress: race.player.progress }, dt, race.time);
    stepCar(car, ai, race.sampled, gripScale, dt);
  });
  // Soft collisions, player against the field.
  for (let i = 1; i < race.cars.length; i++) {
    for (let j = i + 1; j < race.cars.length; j++) collideCars(race.cars[i], race.cars[j]);
    collideCars(race.player, race.cars[i]);
  }
  // Laps, checkpoints and finish for every car.
  race.cars.forEach((car) => {
    if (car.finished) return;
    const total = race.sampled.total;
    const quarter = total / 4;
    const q = Math.floor(car.trackS / quarter);
    if (q === (car.checkpoints + 1) % 4) car.checkpoints++;
    // Crossed the start line with the last three quarters visited (the grid
    // sits just before the line, so three quarters prove a full lap).
    if (car.checkpoints >= 3 && car.trackS < quarter && car.prevS > total - quarter) {
      car.checkpoints = 0;
      car.lap++;
      const lapTime = race.raceTime - car.lapStart;
      car.lapStart = race.raceTime;
      if (car.isPlayer) {
        race.lastLap = lapTime;
        race.lapTimes.push(lapTime);
        if (!race.bestLap || lapTime < race.bestLap) race.bestLap = lapTime;
        if (car.lap === RACE_LAPS) { race.message = 'FINAL LAP!'; race.messageT = 1.6; }
        else { race.message = `LAP ${car.lap}/${RACE_LAPS}`; race.messageT = 1.0; }
      }
      if (car.lap > RACE_LAPS) finishCar(race, car);
    }
    car.prevS = car.trackS;
    car.progress = (Math.min(car.lap, RACE_LAPS + 1) - 1) * total + car.trackS;
  });
  // Time-trial ghost: record the player's trail on the best lap.
  if (race.mode === 'trial') recordGhost(race, dt);
  // Positions by progress.
  const order = [...race.cars].sort((a, b) => b.progress - a.progress);
  order.forEach((car, i) => { car.position = i + 1; });
  race.player.position = race.player.position || 13;
  // Race ends when the player finishes, or all rivals do.
  if (race.player.finished) {
    // Let the field trickle in for a beat, then show results.
    race.finishT = (race.finishT ?? 0) + dt;
    if (race.finishT > 1.6) race.state = 'results';
  }
  if (race.messageT > 0) race.messageT -= dt;
}

/** Mark a car finished, record its time and place in the results table. */
export function finishCar(race, car) {
  car.finished = true;
  car.finishTime = race.raceTime;
  car.position = race.finishedCount + 1;
  race.finishedCount++;
  race.results.push({ name: car.name, car: car.def.name, color: car.def.color, time: car.finishTime, bestLap: car.bestLap || 0, isPlayer: car.isPlayer });
  if (car.isPlayer) {
    race.message = car.position === 1 ? 'YOU WIN!' : `P${car.position} — FINISH!`;
    race.messageT = 2.0;
    race.finishT = 0;
  }
}

/** Record the player's position trail for the time-trial ghost replay. */
export function recordGhost(race, dt) {
  race.ghostTimer = (race.ghostTimer ?? 0) + dt;
  if (race.ghostTimer >= 0.1) {
    race.ghostTimer = 0;
    race.ghostTrail.push({ x: race.player.x, y: race.player.y, angle: race.player.angle, t: race.raceTime });
    if (race.ghostTrail.length > 4000) race.ghostTrail.shift();
  }
}

/** Championship points for a finishing position (1-based). */
export function pointsFor(position) {
  return CHAMP_POINTS[position - 1] ?? 0;
}

/** Grid slot for a car index: returns {s, lateral} on the track. */
export function gridSlot(sampled, i) {
  const row = Math.floor(i / 2), col = i % 2;
  return { s: sampled.total - 40 - row * 80, lateral: col === 0 ? -26 : 26 };
}

export { pointAt };
