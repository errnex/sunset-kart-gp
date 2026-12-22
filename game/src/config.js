// Sunset Kart GP — shared constants: tracks, karts, items, difficulty.
// Pure data + tiny helpers, no DOM, so test-logic.mjs can import it in Node.

export const STEP = 1 / 60;
export const SEG_LEN = 200;          // world units per road segment
export const ROAD_W = 2100;          // half-width of the drivable road
export const RUMBLE = 3;             // segments per kerb colour band
export const DRAW_DIST = 96;         // segments drawn ahead
export const CAM_H = 1150;
export const CAM_DEPTH = 0.84;       // 1 / tan(fov/2)
export const PLAYER_Z = CAM_H * CAM_DEPTH;
export const LAPS = 3;
export const CHECKPOINTS_PER_LAP = 4;
export const MAX_SPEED = SEG_LEN * 15;          // 3000 u/s, ~35s laps
export const BOOST_SPEED = MAX_SPEED * 1.32;
export const OFFROAD_SPEED = MAX_SPEED * 0.34;
export const ACCEL = MAX_SPEED / 4.2;
export const BRAKE = -MAX_SPEED * 0.9;
export const DECEL = -MAX_SPEED / 6;
export const CENTRIFUGAL = 0.31;
export const BEST_KEY = 'sunset-kart-gp-best';

export const DIFFICULTIES = [
  { id: 'chill',   name: 'Chill',   aiSpeed: 0.86, aiSkill: 0.55, rubber: 0.10 },
  { id: 'touring', name: 'Touring', aiSpeed: 0.95, aiSkill: 0.78, rubber: 0.07 },
  { id: 'turbo',   name: 'Turbo',   aiSpeed: 1.03, aiSkill: 0.95, rubber: 0.04 },
];

// Original item set. `icon` is drawn procedurally; no emoji, no borrowed names.
export const ITEMS = [
  { id: 'chili',   name: 'Turbo Chili',   color: '#e63b2e', weightBack: 30, weightFront: 12 },
  { id: 'bubble',  name: 'Bubble Shield', color: '#39c2d7', weightBack: 22, weightFront: 30 },
  { id: 'peel',    name: 'Slip Peel',     color: '#f2c230', weightBack: 20, weightFront: 34 },
  { id: 'coconut', name: 'Seeker Coconut',color: '#8a5a33', weightBack: 28, weightFront: 8 },
];

// Player first, then 7 rivals. Colours are the kart + helmet palette.
export const KARTS = [
  { name: 'You',   body: '#ff5a3c', accent: '#ffd23c', helmet: '#fff3e0', skin: '#c98a5e' },
  { name: 'Mango', body: '#ffb020', accent: '#7a3b12', helmet: '#ff8a3c', skin: '#8a5a3a' },
  { name: 'Coral', body: '#ff6b9d', accent: '#ffffff', helmet: '#ffd6e7', skin: '#e8b08a' },
  { name: 'Lagoon',body: '#12b5a5', accent: '#083b4c', helmet: '#b8fff4', skin: '#6e4630' },
  { name: 'Plum',  body: '#8b5cf6', accent: '#ffd23c', helmet: '#e4d7ff', skin: '#d9a06b' },
  { name: 'Lime',  body: '#7ac74f', accent: '#1d4d1f', helmet: '#eaffd0', skin: '#a06a42' },
  { name: 'Sky',   body: '#3c8dff', accent: '#ffffff', helmet: '#cfe8ff', skin: '#f0c297' },
  { name: 'Cocoa', body: '#a0522d', accent: '#ffe0b3', helmet: '#ffcf99', skin: '#5c3a26' },
];

// A track is a list of sections: [segments, curve, hill]. Curve sign = bend
// direction, hill is total rise over the section. Palettes drive the render.
export const TRACKS = [
  {
    id: 'sunset-coast', name: 'Sunset Coast', tag: 'Palms, sea breeze, gentle sweepers',
    palette: {
      skyTop: '#3b2a6d', skyMid: '#c94f6d', skyLow: '#ff9e57', sun: '#ffd76e',
      sea: '#2e7fa8', seaHi: '#ffd9a0', sand: '#f2c98a', grass: '#5fae5a', grassAlt: '#54a050',
      road: '#5b5566', roadAlt: '#554f60', kerbA: '#f6f0e6', kerbB: '#e63b2e', lane: '#ffe9c9',
      hill: '#7a4a72', hill2: '#5d3866',
    },
    sections: [
      [25, 0, 0], [30, 1.2, 600], [25, 0, -300], [35, -2.0, 900], [20, 0, 0],
      [30, 2.6, -700], [25, -1.0, 400], [40, 0, 1200], [30, -3.2, -900], [25, 1.6, 0],
      [20, 0, -500], [30, 3.4, 800], [25, -2.2, -400], [35, 0, 0],
    ],
    decor: ['palm', 'palm', 'umbrella', 'sign', 'rock', 'palm', 'lamp'],
    landmark: 'lighthouse',
  },
  {
    id: 'coral-bay', name: 'Coral Bay Loop', tag: 'Tight bays, big climbs, harbour lights',
    palette: {
      skyTop: '#274b73', skyMid: '#e2703a', skyLow: '#ffc46b', sun: '#fff0a6',
      sea: '#1f8a9e', seaHi: '#ffe3ae', sand: '#f7d9a8', grass: '#4da56b', grassAlt: '#45975f',
      road: '#4f5468', roadAlt: '#484e60', kerbA: '#ffffff', kerbB: '#12b5a5', lane: '#d8fff4',
      hill: '#4a5d8a', hill2: '#37486e',
    },
    sections: [
      [20, 0, 0], [25, -2.4, 800], [20, 2.8, -500], [30, 0, 1400], [25, 3.8, -1000],
      [20, -1.4, 0], [35, -3.6, 600], [20, 0, -800], [30, 2.0, 1000], [25, -4.2, -600],
      [20, 1.2, 300], [30, 0, -400], [25, 4.4, 500], [20, -2.0, 0], [25, 0, 0],
    ],
    decor: ['palm', 'lamp', 'umbrella', 'sign', 'palm', 'rock', 'lamp'],
    landmark: 'grandstand',
  },
  {
    id: 'ember-ridge', name: 'Ember Ridge', tag: 'Volcano switchbacks at dusk',
    palette: {
      skyTop: '#2a1a4a', skyMid: '#a83a5e', skyLow: '#ff7a45', sun: '#ffb347',
      sea: '#3a5f8a', seaHi: '#ffb98a', sand: '#d99a6c', grass: '#6b8f4e', grassAlt: '#608244',
      road: '#4a4250', roadAlt: '#443d4a', kerbA: '#ffe8d6', kerbB: '#ff5a3c', lane: '#ffd9b3',
      hill: '#5e3350', hill2: '#47263e',
    },
    sections: [
      [22, 0, 300], [28, 3.6, 1200], [22, -4.6, -700], [26, 0, 1600], [24, -3.0, -1200],
      [30, 4.8, 600], [20, 0, -500], [28, -5.2, 900], [22, 2.4, -900], [26, 0, 700],
      [24, 5.4, -600], [28, -2.6, 0], [22, 0, -400], [26, 3.2, 500], [24, 0, 0],
    ],
    decor: ['rock', 'palm', 'sign', 'lamp', 'rock', 'umbrella', 'palm'],
    landmark: 'volcano',
  },
];

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function overlap(x1, w1, x2, w2, pct = 1) {
  const half1 = (w1 * pct) / 2, half2 = (w2 * pct) / 2;
  return !(x1 + half1 < x2 - half2 || x1 - half1 > x2 + half2);
}
export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
export function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;
}
