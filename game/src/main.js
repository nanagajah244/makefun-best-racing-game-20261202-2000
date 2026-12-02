// Boot and the one loop for APEX MONSOON: input is read every frame, the race
// advances in fixed 1/60 s steps, and the renderer paints what is there. The
// game moves between four screens: menu, race, paused and results.
//
// ?shot=cover|hairpin|finish (with &seed=N) stages that scene instead of the
// menu, paints it twice and sets window.__shotReady for a screenshot.
import { createRace, stepRace, pointsFor } from './race.js';
import { createRenderer, SCREEN_MENU, SCREEN_RACE, SCREEN_RESULTS, SCREEN_PAUSED } from './render.js';
import { createInput, readDriveInput, readActions, ACTION_PAUSE, ACTION_RESTART, ACTION_MENU, ACTION_MUTE } from './input.js';
import { createAudio } from './audio.js';
import { loadChampionship, saveChampionship, applyRaceToChampionship, recordBestLap } from './championship.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const audio = createAudio();

const state = {
  screen: SCREEN_MENU,
  trackIndex: 0,
  carIndex: 0,
  race: null,
  champ: loadChampionship(),
  standings: [],
  mode: 'race',
};

function refreshStandings() {
  state.standings = [...state.champ.table].sort((a, b) => b.points - a.points);
}
refreshStandings();

function startRace(mode) {
  audio.ensure();
  state.mode = mode;
  const trackIndex = mode === 'champ' ? state.champ.round % 6 : state.trackIndex;
  state.race = createRace(trackIndex, state.carIndex, mode === 'trial' ? 'trial' : 'race', seed + Date.now() % 97);
  state.screen = SCREEN_RACE;
  status.textContent = 'Race started. Good luck.';
}

/** Finish a race: points, best lap, championship, then the results screen. */
function onRaceFinished() {
  const race = state.race;
  if (!race || state.screen === SCREEN_RESULTS) return;
  if (race.bestLap) recordBestLap(race.track.id, race.bestLap);
  if (state.mode === 'champ') {
    applyRaceToChampionship(state.champ, race);
    refreshStandings();
  }
  audio.fanfare();
  state.screen = SCREEN_RESULTS;
  status.textContent = `Race finished. Position ${race.player.position || '?'}.`;
}

function handleClick() {
  const click = input.mouse.clicked;
  if (!click) return;
  input.mouse.clicked = null;
  for (const b of renderer.ui.buttons) {
    if (click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h) {
      audio.ensure();
      if (b.action === 'car') state.carIndex = b.data;
      else if (b.action === 'track') state.trackIndex = b.data;
      else if (b.action === 'race') startRace('race');
      else if (b.action === 'trial') startRace('trial');
      else if (b.action === 'champ') {
        state.champ = loadChampionship();
        if (state.champ.round >= 6) state.champ = { round: 0, table: state.champ.table.map((t) => ({ ...t, points: 0 })) };
        saveChampionship(state.champ);
        refreshStandings();
        startRace('champ');
      } else if (b.action === 'rematch') startRace(state.mode);
      else if (b.action === 'next') {
        if (state.mode === 'champ' && state.champ.round < 6) startRace('champ');
        else { state.trackIndex = (state.trackIndex + 1) % 6; startRace(state.mode); }
      } else if (b.action === 'menu') { state.screen = SCREEN_MENU; refreshStandings(); }
      return;
    }
  }
}

let last = performance.now();
let acc = 0;
let countdownBeep = 4;

function frame(now) {
  const dt = Math.min(MAX_FRAME, (now - last) / 1000);
  last = now;
  renderer.ui.hover = { x: input.mouse.x, y: input.mouse.y };
  handleClick();
  for (const action of readActions(input)) {
    if (action === ACTION_MUTE) audio.toggle();
    if (action === ACTION_PAUSE && state.screen === SCREEN_RACE) state.screen = SCREEN_PAUSED;
    else if (action === ACTION_PAUSE && state.screen === SCREEN_PAUSED) state.screen = SCREEN_RACE;
    else if (action === ACTION_RESTART && (state.screen === SCREEN_RACE || state.screen === SCREEN_PAUSED)) startRace(state.mode);
    else if (action === ACTION_MENU) { state.screen = SCREEN_MENU; refreshStandings(); }
  }
  acc += dt;
  while (acc >= STEP) {
    acc -= STEP;
    if (state.screen === SCREEN_RACE && state.race) {
      const race = state.race;
      const before = race.state;
      stepRace(race, readDriveInput(input), STEP);
      if (race.state === 'countdown') {
        const n = Math.ceil(race.countdown);
        if (n !== countdownBeep && n > 0) { countdownBeep = n; audio.beep(440, 0.1); }
      } else if (before === 'countdown' && race.state === 'racing') { audio.beep(880, 0.25); countdownBeep = 4; }
      audio.update(race.player.speed, race.player.drifting, race.player.boosting);
      if (race.state === 'results') onRaceFinished();
      if (race.player.finished && race.state === 'racing') {
        // stepRace flips to results after a beat; keep the loop honest.
      }
    }
  }
  renderer.render(state);
  requestAnimationFrame(frame);
}

if (shot) {
  // Staged screenshot mode: build the scene, paint it twice, signal readiness.
  const staged = stageShot(shot, renderer);
  state.race = staged.race;
  state.screen = staged.screen === 'results' ? SCREEN_RESULTS : SCREEN_RACE;
  // Staged scenes are already settled: paint twice, no stepping, so the cars
  // stay exactly where the staging put them.
  renderer.render(state);
  renderer.render(state);
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}

export { pointsFor };
