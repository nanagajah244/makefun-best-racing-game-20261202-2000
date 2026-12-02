// Six original circuits for APEX MONSOON. Each track is a closed loop of control
// points; sampleTrack turns them into a dense Catmull-Rom centreline with a
// cumulative-length table, per-point curvature and a racing line offset, so the
// physics, the AI and the minimap all share one source of truth.
export const TRACK_WIDTH = 116;
export const LAPS = 5;

/** A track definition: name, flavour, weather, grip and its control points. */
export const TRACKS = [
  {
    id: 'monsoon-bay', name: 'MONSOON BAY', place: 'Night street circuit · Jakarta rain',
    weather: 'rain', grip: 0.92, sky: '#0b1026', ground: '#10182e',
    points: [[420, 300], [900, 220], [1500, 230], [2050, 300], [2280, 620], [2100, 900], [2280, 1150], [2050, 1420], [1500, 1500], [950, 1480], [480, 1380], [300, 1050], [330, 700], [300, 480]],
  },
  {
    id: 'ember-hairpins', name: 'EMBER HAIRPINS', place: 'Mountain climb · dusk, dry',
    weather: 'dusk', grip: 1.0, sky: '#2a1210', ground: '#241a12',
    points: [[500, 400], [1100, 320], [1700, 380], [2100, 500], [1900, 750], [2250, 950], [1850, 1150], [2150, 1380], [1500, 1450], [1100, 1250], [1400, 1000], [900, 950], [550, 1150], [350, 850], [420, 620]],
  },
  {
    id: 'coral-sprint', name: 'CORAL SPRINT', place: 'Coastal sweepers · bright noon',
    weather: 'clear', grip: 1.05, sky: '#0a2436', ground: '#0e2a24',
    points: [[400, 700], [800, 350], [1400, 300], [2000, 420], [2250, 800], [2000, 1200], [1500, 1450], [900, 1400], [450, 1150], [320, 900]],
  },
  {
    id: 'neon-docks', name: 'NEON DOCKS', place: 'Container port · night, 90° corners',
    weather: 'night', grip: 0.97, sky: '#070a18', ground: '#12141f',
    points: [[450, 350], [1200, 350], [1950, 350], [2100, 700], [1650, 700], [1650, 1050], [2100, 1050], [2100, 1400], [1300, 1400], [1300, 1050], [850, 1050], [850, 1400], [400, 1400], [400, 700]],
  },
  {
    id: 'dust-bowl', name: 'DUST BOWL', place: 'Desert ring · long sweepers, loose grip',
    weather: 'dust', grip: 0.88, sky: '#33230f', ground: '#2c2113',
    points: [[600, 500], [1200, 300], [1900, 380], [2250, 700], [2150, 1100], [1700, 1450], [1000, 1480], [450, 1250], [320, 850]],
  },
  {
    id: 'glacier-pass', name: 'GLACIER PASS', place: 'Snow pass · long straights, ice patches',
    weather: 'snow', grip: 0.85, sky: '#0d1c2c', ground: '#16222e',
    points: [[400, 400], [1300, 300], [2100, 350], [2280, 750], [1900, 1000], [2250, 1250], [1700, 1480], [900, 1450], [350, 1200], [300, 800]],
  },
];

/** Catmull-Rom sample of a closed loop. Returns dense points + length tables. */
export function sampleTrack(track, perSeg = 26) {
  const p = track.points;
  const n = p.length;
  const pts = [];
  const catmull = (p0, p1, p2, p3, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n];
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg;
      pts.push({ x: catmull(p0[0], p1[0], p2[0], p3[0], t), y: catmull(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }
  // Cumulative length, curvature and tangent per point.
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = cum[pts.length];
  const curv = pts.map((_, i) => {
    const a = pts[(i - 3 + pts.length) % pts.length], b = pts[(i + 3) % pts.length];
    const angA = Math.atan2(pts[(i + 1) % pts.length].y - pts[(i - 1 + pts.length) % pts.length].y, pts[(i + 1) % pts.length].x - pts[(i - 1 + pts.length) % pts.length].x);
    void a; void b; void angA;
    const d1 = Math.atan2(pts[(i + 1) % pts.length].y - pts[i].y, pts[(i + 1) % pts.length].x - pts[i].x);
    const d0 = Math.atan2(pts[i].y - pts[(i - 1 + pts.length) % pts.length].y, pts[i].x - pts[(i - 1 + pts.length) % pts.length].x);
    let d = d1 - d0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  });
  return { pts, cum, total, curv, width: TRACK_WIDTH };
}

/** Distance along the track (0..total) of the centreline point nearest to (x, y). */
export function nearestOnTrack(sampled, x, y, hint = 0) {
  const { pts, cum, total } = sampled;
  const count = pts.length;
  let best = hint, bestD = Infinity;
  // Local search around the hint, then a coarse global sweep if that fails.
  for (let k = -40; k <= 40; k++) {
    const i = (((hint + k) % count) + count) % count;
    const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  if (bestD > 400 * 400) {
    for (let i = 0; i < count; i += 4) {
      const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    for (let k = -6; k <= 6; k++) {
      const i = (((best + k) % count) + count) % count;
      const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  const p = pts[best];
  const dist = Math.hypot(x - p.x, y - p.y);
  return { index: best, s: cum[best], dist, total, point: p };
}

/** Centreline point + heading at distance s along the track. */
export function pointAt(sampled, s) {
  const { pts, cum, total } = sampled;
  const count = pts.length;
  let wrapped = ((s % total) + total) % total;
  let lo = 0, hi = count;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] <= wrapped) lo = mid + 1; else hi = mid; }
  const i = Math.max(0, lo - 1);
  const j = (i + 1) % count;
  const segLen = cum[i + 1] - cum[i] || 1;
  const t = (wrapped - cum[i]) / segLen;
  const x = pts[i].x + (pts[j].x - pts[i].x) * t;
  const y = pts[i].y + (pts[j].y - pts[i].y) * t;
  const angle = Math.atan2(pts[j].y - pts[i].y, pts[j].x - pts[i].x);
  const ahead = pointAtRaw(sampled, wrapped + 260);
  return { x, y, angle, curvAhead: ahead.curv };
}

/** Raw point lookup without the curvature lookahead (used internally). */
export function pointAtRaw(sampled, s) {
  const { pts, cum, total, curv } = sampled;
  const count = pts.length;
  let wrapped = ((s % total) + total) % total;
  let lo = 0, hi = count;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] <= wrapped) lo = mid + 1; else hi = mid; }
  const i = Math.max(0, lo - 1);
  const j = (i + 1) % count;
  const segLen = cum[i + 1] - cum[i] || 1;
  const t = (wrapped - cum[i]) / segLen;
  return { x: pts[i].x + (pts[j].x - pts[i].x) * t, y: pts[i].y + (pts[j].y - pts[i].y) * t, curv: curv[i] };
}
