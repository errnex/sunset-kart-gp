// Screenshot scenes behind ?shot=cover|grid|items|finish. Each stages the
// real simulation into a representative moment (same seed = same frame).
// Cover rule: cover is mid-race gameplay — one focal kart scene, warm
// palette, HUD numbers/icons only (well under 12 short labels).
import { SEG_LEN, MAX_SPEED, BOOST_SPEED, LAPS } from './config.js';
import { wrapZ } from './track.js';

function place(world, kart, progress, x, speed) {
  const L = world.track.trackLength;
  kart.progress = progress;
  kart.z = wrapZ(world.track, progress);
  kart.x = x;
  kart.speed = speed;
  kart.lap = Math.min(LAPS, Math.floor(Math.max(0, progress) / L) + 1);
  kart.checkpoint = Math.floor(((progress % L) / L) * 4) % 4;
  kart.finished = false;
  kart.spinT = 0;
}

// Find a photogenic bend: moderate curve, some elevation change.
function scenicProgress(world, lapBase) {
  const segs = world.track.segments;
  let best = Math.floor(segs.length * 0.42), bestScore = -1;
  for (let i = Math.floor(segs.length * 0.25); i < segs.length * 0.75; i++) {
    const c = Math.abs(segs[i].curve);
    const score = (c > 0.7 && c < 2.4 ? 2 : 0) + Math.min(1, Math.abs(segs[i].p2.world.y) / 900);
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return lapBase + best * SEG_LEN;
}

export function stageShot(name, world) {
  const L = world.track.trackLength;
  world.reset();
  if (name === 'grid') {
    world.state = 'countdown';
    world.countT = 2.05; // two red lights lit
    world.time = 0;
    return { screen: 'race' };
  }
  if (name === 'finish') {
    const base = LAPS * L;
    place(world, world.player, base + 400, 0, MAX_SPEED * 0.5);
    world.player.finished = true; world.player.finishTime = 214.6; world.player.lap = LAPS;
    const gaps = [900, 2100, 5200, 8400, 12900, 17800, 24100];
    gaps.forEach((gap, i) => {
      const k = world.karts[i + 1];
      place(world, k, base + 400 - gap, [-0.4, 0.45, -0.2, 0.3, -0.55, 0.15, 0.6][i], MAX_SPEED * 0.72);
      if (i < 2) { k.finished = true; k.finishTime = 214.6 + gap / MAX_SPEED * 1.6; k.lap = LAPS; }
    });
    world.time = 214.6;
    world.state = 'finished';
    world.banner = ''; world.bannerT = 0;
    world.updatePositions();
    return { screen: 'results' };
  }
  // cover + items: mid-race, lap 2, player running 3rd and boosting.
  const anchor = scenicProgress(world, L);
  world.state = 'race';
  world.time = name === 'items' ? 96.4 : 84.6;
  place(world, world.player, anchor, -0.18, BOOST_SPEED * 0.9);
  world.player.boostT = 1.2;
  world.player.steerVis = 0.55;
  world.player.item = name === 'items' ? 'coconut' : 'chili';
  if (name === 'items') { world.player.shieldT = 5; world.player.boostT = 0; world.player.speed = MAX_SPEED * 0.94; }
  const ahead = [
    { d: SEG_LEN * 9, x: 0.46 }, { d: SEG_LEN * 16, x: -0.5 },
  ];
  const behind = [
    { d: -SEG_LEN * 4, x: 0.52 }, { d: -SEG_LEN * 8.5, x: -0.58 },
    { d: -SEG_LEN * 15, x: 0.1 }, { d: -SEG_LEN * 24, x: -0.35 }, { d: -SEG_LEN * 36, x: 0.44 },
  ];
  ahead.forEach((s, i) => place(world, world.karts[i + 1], anchor + s.d, s.x, MAX_SPEED * 0.93));
  behind.forEach((s, i) => place(world, world.karts[i + 3], anchor + s.d, s.x, MAX_SPEED * 0.9));
  world.karts[1].item = 'peel';
  world.banner = '';
  world.bannerT = 0;
  world.updatePositions();
  // A dropped peel + seeker coconut in flight for the items scene.
  if (name === 'items') {
    world.hazards.push({ z: wrapZ(world.track, anchor + SEG_LEN * 7), x: -0.62, t: 20, owner: 2 });
    world.projectiles.push({
      z: wrapZ(world.track, anchor + SEG_LEN * 6), x: -0.12,
      speed: MAX_SPEED * 1.3, owner: 0, target: 1, t: 4,
    });
  }
  return { screen: 'race' };
}
