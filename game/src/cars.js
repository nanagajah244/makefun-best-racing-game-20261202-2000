// Eight original cars for APEX MONSOON. Each car is a different handling deal:
// top speed, acceleration, grip and drift trade against each other, and each
// silhouette (length, width, spoiler, nose) is drawn differently in render.js.
export const CARS = [
  { id: 'komet', name: 'KOMET GT', desc: 'Balanced all-rounder', top: 212, accel: 0.62, grip: 1.0, drift: 0.9, color: '#ff3b30', dark: '#8f130d', len: 46, wid: 22, spoiler: 'wing', nose: 'sharp' },
  { id: 'badai', name: 'BADAI S', desc: 'Drift king, loose rear', top: 198, accel: 0.58, grip: 0.82, drift: 1.45, color: '#ff9500', dark: '#8a4d00', len: 44, wid: 22, spoiler: 'duck', nose: 'round' },
  { id: 'petir', name: 'PETIR X', desc: 'Fastest on straights', top: 228, accel: 0.5, grip: 0.92, drift: 0.8, color: '#0a84ff', dark: '#063a75', len: 50, wid: 20, spoiler: 'wing', nose: 'sharp' },
  { id: 'rawa', name: 'RAWA 4x4', desc: 'Grips anything, slow top', top: 188, accel: 0.68, grip: 1.18, drift: 0.6, color: '#30d158', dark: '#0f5c22', len: 46, wid: 26, spoiler: 'rack', nose: 'flat' },
  { id: 'senja', name: 'SENJA R', desc: 'Featherweight corner carver', top: 204, accel: 0.72, grip: 1.08, drift: 1.0, color: '#bf5af2', dark: '#571a7d', len: 40, wid: 20, spoiler: 'none', nose: 'sharp' },
  { id: 'ombak', name: 'OMBAK T', desc: 'Heavy bruiser, huge boost', top: 206, accel: 0.55, grip: 0.95, drift: 1.1, color: '#64d2ff', dark: '#14506e', len: 52, wid: 24, spoiler: 'wing', nose: 'flat' },
  { id: 'api', name: 'API-9', desc: 'Rocket launch, twitchy', top: 220, accel: 0.8, grip: 0.85, drift: 1.2, color: '#ffd60a', dark: '#7a5f00', len: 44, wid: 21, spoiler: 'duck', nose: 'sharp' },
  { id: 'kabut', name: 'KABUT Z', desc: 'Rain specialist, surefooted', top: 200, accel: 0.6, grip: 1.12, drift: 0.85, color: '#e5e5ea', dark: '#5c5c66', len: 46, wid: 22, spoiler: 'rack', nose: 'round' },
];

/** Rival names: 12 original drivers filling the grid with the player. */
export const RIVALS = [
  { name: 'RINA', car: 1 }, { name: 'DEWA', car: 2 }, { name: 'SARI', car: 3 },
  { name: 'BIMO', car: 4 }, { name: 'LALA', car: 5 }, { name: 'AGUS', car: 6 },
  { name: 'PUTRI', car: 7 }, { name: 'EKO', car: 0 }, { name: 'MAYA', car: 2 },
  { name: 'JOKO', car: 4 }, { name: 'TARI', car: 6 }, { name: 'FAJAR', car: 3 },
];

/** Championship points for positions 1..12 (13th scores 0). */
export const CHAMP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1, 0, 0, 0];

/** Medal for a race result, shown on the results screen. */
export function medalFor(position, total) {
  if (position === 1) return { label: 'GOLD', color: '#ffd60a' };
  if (position === 2) return { label: 'SILVER', color: '#e5e5ea' };
  if (position === 3) return { label: 'BRONZE', color: '#ff9500' };
  if (position <= Math.ceil(total / 2)) return { label: 'TOP HALF', color: '#30d158' };
  return { label: 'FINISHER', color: '#8e8e93' };
}
