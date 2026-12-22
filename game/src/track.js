// Track building: turns section lists into road segments with world x/y/z,
// roadside decor, item-box rows, checkpoints and a minimap outline.
// Pure logic (no DOM) — imported by both the game and test-logic.mjs.
import { SEG_LEN, CHECKPOINTS_PER_LAP } from './config.js';

const EASE = (a, b, t) => a + (b - a) * t * t * (3 - 2 * t); // smoothstep

export function buildTrack(def, rng) {
  const segments = [];
  let y = 0;
  const addSegment = (curve, y1, y2) => {
    const n = segments.length;
    segments.push({
      index: n, curve,
      p1: { world: { x: 0, y: y1, z: n * SEG_LEN }, camera: {}, screen: {} },
      p2: { world: { x: 0, y: y2, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
      sprites: [], itemRow: null, checkpoint: -1, fog: 0, looped: false, clip: 0,
    });
  };
  const addRoad = (enter, hold, leave, curve, dy) => {
    const total = enter + hold + leave;
    const startY = y, endY = y + dy;
    for (let n = 0; n < enter; n++) addSegment(EASE(0, curve, n / enter), EASE(startY, endY, n / total), EASE(startY, endY, (n + 1) / total));
    for (let n = 0; n < hold; n++) addSegment(curve, EASE(startY, endY, (enter + n) / total), EASE(startY, endY, (enter + n + 1) / total));
    for (let n = 0; n < leave; n++) addSegment(EASE(curve, 0, n / leave), EASE(startY, endY, (enter + hold + n) / total), EASE(startY, endY, (enter + hold + n + 1) / total));
    y = endY;
  };
  for (const [len, curve, dy] of def.sections) {
    const enter = Math.max(4, Math.floor(len * 0.3));
    const leave = Math.max(4, Math.floor(len * 0.3));
    addRoad(enter, Math.max(2, len - enter - leave), leave, curve, dy);
  }
  // Close the loop vertically: ease the last stretch back to y=0.
  const tail = Math.min(40, segments.length >> 2);
  for (let i = 0; i < tail; i++) {
    const seg = segments[segments.length - tail + i];
    const t = (i + 1) / tail;
    seg.p2.world.y = EASE(seg.p2.world.y, 0, t * t);
    if (i + 1 < tail) segments[segments.length - tail + i + 1].p1.world.y = seg.p2.world.y;
  }
  segments[segments.length - 1].p2.world.y = 0;

  const trackLength = segments.length * SEG_LEN;

  // Roadside decor: alternating sides, denser near the start straight.
  for (let n = 4; n < segments.length; n += 2) {
    const seg = segments[n];
    const side = (n / 2) % 2 === 0 ? -1 : 1;
    if (rng.chance(0.82)) {
      seg.sprites.push({ kind: rng.pick(def.decor), offset: side * rng.range(1.7, 3.4), scale: rng.range(0.85, 1.5) });
    }
    if (rng.chance(0.3)) {
      seg.sprites.push({ kind: rng.pick(def.decor), offset: -side * rng.range(2.2, 4.2), scale: rng.range(0.8, 1.3) });
    }
  }
  // Landmarks at fixed fractions so every track reads differently.
  const marks = [0.02, 0.3, 0.55, 0.8];
  for (const f of marks) {
    const seg = segments[Math.floor(segments.length * f) % segments.length];
    seg.sprites.push({ kind: def.landmark, offset: f < 0.5 ? -3.6 : 3.6, scale: 2.6 });
  }
  // Start gantry + grandstand on the opening straight.
  segments[2].sprites.push({ kind: 'gantry', offset: 0, scale: 1 });
  segments[8].sprites.push({ kind: 'grandstand', offset: -3.4, scale: 2.4 });
  segments[14].sprites.push({ kind: 'grandstand', offset: 3.4, scale: 2.4 });

  // Item-box rows: 5 boxes across the road, roughly every 1/8 lap.
  const itemRows = [];
  for (let r = 1; r <= 8; r++) {
    const idx = Math.floor((segments.length * (r - 0.5)) / 8) + 12;
    const row = { segment: idx, boxes: [-0.72, -0.36, 0, 0.36, 0.72].map((x) => ({ x, taken: 0 })) };
    segments[idx].itemRow = row;
    itemRows.push(row);
  }
  // Checkpoints at quarter-lap marks (checkpoint 0 = start/finish line).
  const checkpoints = [];
  for (let c = 0; c < CHECKPOINTS_PER_LAP; c++) {
    const idx = Math.floor((segments.length * c) / CHECKPOINTS_PER_LAP);
    segments[idx].checkpoint = c;
    checkpoints.push(idx);
  }

  // Minimap outline: integrate heading from curvature, then normalise.
  const outline = [];
  let hx = 0, hz = 0, heading = 0;
  for (let n = 0; n < segments.length; n += 3) {
    heading += segments[n].curve * 0.01 + (Math.PI * 2 * 3) / segments.length;
    hx += Math.sin(heading) * 3; hz += Math.cos(heading) * 3;
    outline.push({ x: hx, y: -hz, seg: n });
  }
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of outline) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const spanX = (maxX - minX) || 1, spanY = (maxY - minY) || 1;
  for (const p of outline) { p.x = (p.x - minX) / spanX; p.y = (p.y - minY) / spanY; }

  return { def, segments, trackLength, itemRows, checkpoints, outline };
}

export function segmentAt(track, z) {
  const n = track.segments.length;
  const idx = Math.floor(z / SEG_LEN) % n;
  return track.segments[idx < 0 ? idx + n : idx];
}
export function wrapZ(track, z) {
  const L = track.trackLength;
  return ((z % L) + L) % L;
}
// Signed shortest distance from a to b along the loop (positive = b ahead).
export function loopDelta(track, a, b) {
  const L = track.trackLength;
  let d = wrapZ(track, b) - wrapZ(track, a);
  if (d > L / 2) d -= L;
  if (d < -L / 2) d += L;
  return d;
}
