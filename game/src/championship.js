// Championship ladder + saved bests for APEX MONSOON. Six rounds, one per
// track; points follow the CHAMP_POINTS table; standings and best lap times
// persist in localStorage so a returning player keeps their ladder.
import { TRACKS } from './tracks.js';
import { pointsFor } from './race.js';

const STANDINGS_KEY = 'apex-monsoon-standings-v1';
const BESTS_KEY = 'apex-monsoon-bests-v1';

function load(key) {
  try { return JSON.parse(window.localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
function save(key, value) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is a bonus */ }
}

/** A fresh 6-round championship: the player plus 12 named rivals. */
export function createChampionship() {
  return {
    round: 0,
    table: [{ name: 'YOU', points: 0, isPlayer: true }].concat(
      ['RINA', 'DEWA', 'SARI', 'BIMO', 'LALA', 'AGUS', 'PUTRI', 'EKO', 'MAYA', 'JOKO', 'TARI', 'FAJAR']
        .map((name) => ({ name, points: 0, isPlayer: false })),
    ),
  };
}

export function loadChampionship() {
  return load(STANDINGS_KEY) || createChampionship();
}

export function saveChampionship(champ) {
  save(STANDINGS_KEY, champ);
}

/** Apply a finished race to the ladder: points by position, rivals scored too. */
export function applyRaceToChampionship(champ, race) {
  const order = [...race.results].sort((a, b) => a.time - b.time);
  order.forEach((row, i) => {
    const entry = champ.table.find((t) => t.name === row.name);
    if (entry) entry.points += pointsFor(i + 1);
  });
  champ.round++;
  champ.table.sort((a, b) => b.points - a.points);
  saveChampionship(champ);
  return champ;
}

/** Next track in the ladder (round 0 → track 0, …). */
export function championshipTrack(champ) {
  return TRACKS[champ.round % TRACKS.length];
}

/** Best lap ever on a track, or 0. */
export function bestLapFor(trackId) {
  const bests = load(BESTS_KEY) || {};
  return bests[trackId] || 0;
}

/** Record a best lap for a track when the new time beats the saved one. */
export function recordBestLap(trackId, time) {
  const bests = load(BESTS_KEY) || {};
  if (!bests[trackId] || time < bests[trackId]) {
    bests[trackId] = time;
    save(BESTS_KEY, bests);
    return true;
  }
  return false;
}
