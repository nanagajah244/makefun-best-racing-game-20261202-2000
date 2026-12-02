// Deterministic screenshot staging for APEX MONSOON. ?shot=cover stages a
// mid-race drift on Monsoon Bay (lap 3, P4, ~178 km/h, rivals close behind);
// ?shot=hairpin stages a dusk hairpin drift on Ember Hairpins; ?shot=finish
// stages the results screen of a won race. Each paints twice and sets
// window.__shotReady so a screenshot runner knows the frame is settled.
// The staged states are real race states produced by the game's own code:
// cars are placed on the centreline by pointAt, positions are computed from
// progress exactly as the live race does, and the renderer paints them.
import { createRace } from './race.js';
import { pointAt, nearestOnTrack } from './tracks.js';

/** The sharpest corner in a stretch of the track (for the hairpin shot). */
function curviestSpot(sampled, fromFrac, toFrac) {
  const total = sampled.total;
  let bestS = total * fromFrac, bestC = 0;
  for (let s = total * fromFrac; s < total * toFrac; s += 40) {
    const c = Math.abs(pointAt(sampled, s).curvAhead || 0);
    if (c > bestC) { bestC = c; bestS = s; }
  }
  return bestS;
}

/** Place a car exactly on the centreline at distance s, moving at speed. */
function placeOnTrack(race, car, s, speed, lateral = 0) {
  const pos = pointAt(race.sampled, s);
  const nx = Math.cos(pos.angle + Math.PI / 2), ny = Math.sin(pos.angle + Math.PI / 2);
  car.x = pos.x + nx * lateral;
  car.y = pos.y + ny * lateral;
  car.angle = pos.angle;
  car.trackS = ((s % race.sampled.total) + race.sampled.total) % race.sampled.total;
  car.trackIndex = nearestOnTrack(race.sampled, car.x, car.y, 0).index;
  car.prevS = car.trackS;
  car.speed = speed;
  car.progress = (car.lap - 1) * race.sampled.total + car.trackS;
}

/** Recompute positions from progress, exactly as the live race does. */
function assignPositions(race) {
  const order = [...race.cars].sort((a, b) => b.progress - a.progress);
  order.forEach((car, i) => { car.position = i + 1; });
}

/** Stage a mid-race moment: lap, position and speed are set on the road. */
function stageMidRace(trackIndex, carIndex, lap, speed, spotFrac, hairpin) {
  const race = createRace(trackIndex, carIndex, 'race', 7);
  race.state = 'racing';
  race.countdown = 0;
  race.raceTime = 95.4;
  race.time = 95.4;
  const sMid = hairpin
    ? curviestSpot(race.sampled, 0.25, 0.75)
    : race.sampled.total * spotFrac;
  const p = race.player;
  p.lap = lap;
  p.lapStart = 0;
  p.boostMeter = 0.97;
  placeOnTrack(race, p, sMid, speed, hairpin ? -14 : 10);
  p.drifting = true;
  // Rivals close around the player: three ahead, the rest just behind.
  race.cars.forEach((car, i) => {
    if (car.isPlayer) return;
    car.lap = lap;
    const ahead = i % 3 === 0;
    const gap = ahead ? 130 + i * 55 : -100 - i * 48;
    placeOnTrack(race, car, sMid + gap, speed - 14 + i * 2, (i % 2 === 0 ? -24 : 26));
  });
  assignPositions(race);
  return race;
}

export function stageShot(shot, renderer) {
  let race = null;
  let screen = 'race';
  if (shot === 'cover') {
    race = stageMidRace(0, 0, 3, 196, 0.42, false); // Monsoon Bay, KOMET GT, lap 3
  } else if (shot === 'hairpin') {
    race = stageMidRace(1, 1, 2, 172, 0.5, true); // Ember Hairpins, BADAI S, lap 2
  } else if (shot === 'finish') {
    race = createRace(0, 0, 'race', 7);
    race.state = 'results';
    race.raceTime = 312.456;
    race.bestLap = 58.214;
    race.player.lap = 5;
    race.player.finishTime = 312.456;
    race.player.position = 1;
    const names = ['YOU', 'RINA', 'DEWA', 'SARI', 'BIMO', 'LALA', 'AGUS', 'PUTRI', 'EKO', 'MAYA', 'JOKO', 'TARI', 'FAJAR'];
    const cars = ['KOMET GT', 'BADAI S', 'PETIR X', 'RAWA 4x4', 'SENJA R', 'OMBAK T', 'API-9', 'KABUT Z'];
    race.results = names.map((name, i) => ({
      name, car: cars[i % cars.length], color: ['#ff3b30', '#ff9500', '#0a84ff', '#30d158', '#bf5af2', '#64d2ff', '#ffd60a', '#e5e5ea'][i % 8],
      time: 312.456 + i * 2.318, bestLap: 58.214 + i * 0.4, isPlayer: i === 0,
    }));
    screen = 'results';
  }
  return { race, screen };
}
