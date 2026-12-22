// Logic tests for Sunset Kart GP — run: node test-logic.mjs
import assert from 'node:assert/strict';
import { TRACKS, DIFFICULTIES, ITEMS, KARTS, LAPS, SEG_LEN, MAX_SPEED, BOOST_SPEED, STEP, formatTime, ordinal } from './game/src/config.js';
import { createRandom } from './game/src/random.js';
import { buildTrack, segmentAt, wrapZ, loopDelta } from './game/src/track.js';
import { World, EV } from './game/src/world.js';
import { stageShot } from './game/src/shots.js';

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed += 1; console.log(`ok - ${msg}`); };

// Counts claimed in the title/README
ok(TRACKS.length === 3, '3 tracks');
ok(KARTS.length === 8, '8 karts (player + 7 AI)');
ok(ITEMS.length === 4, '4 items');
ok(LAPS === 3, '3 laps');
ok(DIFFICULTIES.length === 3, '3 difficulty levels');

// Track geometry for every track
for (const def of TRACKS) {
  const t = buildTrack(def, createRandom(7));
  ok(t.segments.length > 220, `${def.name}: ${t.segments.length} segments`);
  ok(t.trackLength === t.segments.length * SEG_LEN, `${def.name}: length consistent`);
  ok(Math.abs(t.segments[t.segments.length - 1].p2.world.y) < 1, `${def.name}: loop closes at y=0`);
  ok(t.itemRows.length === 8 && t.itemRows.every((r) => r.boxes.length === 5), `${def.name}: 8 item rows x 5 boxes`);
  ok(t.checkpoints.length === 4, `${def.name}: 4 checkpoints per lap`);
  ok(t.outline.length > 60, `${def.name}: minimap outline ${t.outline.length} pts`);
  const curves = t.segments.map((s) => Math.abs(s.curve));
  ok(Math.max(...curves) > 2.5, `${def.name}: real corners (max curve ${Math.max(...curves).toFixed(1)})`);
  ok(t.segments.some((s) => s.sprites.some((sp) => sp.kind === def.landmark)), `${def.name}: landmark placed`);
  ok(t.segments[2].sprites.some((sp) => sp.kind === 'gantry'), `${def.name}: start gantry`);
}

// wrap / delta math
{
  const t = buildTrack(TRACKS[0], createRandom(1));
  ok(wrapZ(t, -SEG_LEN) === t.trackLength - SEG_LEN, 'wrapZ negative');
  ok(loopDelta(t, t.trackLength - 100, 100) === 200, 'loopDelta across line');
  ok(segmentAt(t, 0).index === 0 && segmentAt(t, t.trackLength - 1).index === t.segments.length - 1, 'segmentAt ends');
}

// Deterministic RNG
{
  const a = createRandom(42), b = createRandom(42);
  ok([a.next(), a.next(), a.next()].join() === [b.next(), b.next(), b.next()].join(), 'seeded RNG deterministic');
}

// Countdown -> race, player accelerates, AI moves
function freshWorld(diff = 1) {
  const w = new World(createRandom(7), TRACKS[0], DIFFICULTIES[diff]);
  return w;
}
{
  const w = freshWorld();
  ok(w.state === 'countdown', 'starts in countdown');
  ok(w.player.position === 8, 'player starts 8th on grid');
  const gas = { steer: 0, gas: true, brake: false, drift: false, item: false };
  let go = false;
  for (let i = 0; i < 60 * 6 && !go; i++) go = Boolean(w.step(STEP, gas) & EV.COUNT_GO);
  ok(go && w.state === 'race', 'countdown reaches GO');
  for (let i = 0; i < 60 * 10; i++) {
    const seg = w.segment(w.player.z + SEG_LEN * 14);
    gas.steer = Math.max(-1, Math.min(1, (-seg.curve * 0.14 - w.player.x) * 2.2));
    w.step(STEP, gas);
  }
  ok(w.player.speed > MAX_SPEED * 0.55, `player accelerates (${Math.round(w.player.speed)})`);
  ok(w.karts.slice(1).every((k) => k.progress > 0), 'all 7 AI karts move');
  const positions = w.karts.map((k) => k.position).sort((a, b) => a - b).join(',');
  ok(positions === '1,2,3,4,5,6,7,8', 'positions are a permutation of 1..8');
}

// Lap + checkpoint progression and finish
{
  const w = freshWorld();
  w.state = 'race';
  const L = w.track.trackLength;
  w.player.progress = L * 0.24; w.player.lap = 1; w.player.checkpoint = 0;
  let ev = w.advanceProgress(w.player, L * 0.02);
  ok(ev & EV.CHECKPOINT, 'quarter checkpoint registers');
  w.player.progress = L - 100; w.player.checkpoint = 3;
  ev = w.advanceProgress(w.player, 200);
  ok((ev & EV.LAP) && w.player.lap === 2, 'crossing line starts lap 2');
  w.player.progress = LAPS * L - 100; w.player.lap = LAPS; w.player.checkpoint = 3;
  ev = w.advanceProgress(w.player, 200);
  ok((ev & EV.FINISH) && w.player.finished && w.state === 'finished', 'final lap crossing finishes race');
  const rows = w.results();
  ok(rows.length === 8 && rows[0].position === 1, 'results list all 8');
}

// Drift charge -> boost on release; short drift gives nothing
{
  const w = freshWorld();
  w.state = 'race';
  w.player.progress = w.track.trackLength * 0.5; w.player.z = w.track.trackLength * 0.5;
  w.player.speed = MAX_SPEED * 0.9; w.player.x = 0;
  const drift = { steer: 1, gas: true, brake: false, drift: true, item: false };
  for (let i = 0; i < 55; i++) { w.player.x = 0; w.step(STEP, drift); }
  ok(w.player.drifting && w.player.driftCharge > 0.45, `drift charges (${w.player.driftCharge.toFixed(2)})`);
  const ev = w.step(STEP, { steer: 0, gas: true, brake: false, drift: false, item: false });
  ok((ev & EV.DRIFT_BOOST) && w.player.boostT > 0, 'releasing drift boosts');
  const w2 = freshWorld(); w2.state = 'race'; w2.player.progress = w2.track.trackLength * 0.5; w2.player.z = w2.track.trackLength * 0.5; w2.player.speed = MAX_SPEED * 0.9;
  for (let i = 0; i < 10; i++) { w2.player.x = 0; w2.step(STEP, drift); }
  const ev2 = w2.step(STEP, { steer: 0, gas: true, brake: false, drift: false, item: false });
  ok(!(ev2 & EV.DRIFT_BOOST), 'tap drift gives no boost');
}

// Items: pickup from a box row, each effect
{
  const w = freshWorld();
  w.state = 'race';
  const row = w.track.itemRows[0];
  w.player.z = row.segment * SEG_LEN + 10; w.player.x = 0; w.player.item = null;
  const ev = w.checkPickup(w.player);
  ok((ev & EV.PICKUP) && ITEMS.some((i) => i.id === w.player.item), `item box grants ${w.player.item}`);
  ok(row.boxes[2].taken > 0, 'box consumed with respawn timer');

  w.player.item = 'chili'; w.useItem(w.player);
  ok(w.player.boostT > 0 && w.maxSpeedFor(w.player) >= BOOST_SPEED * 0.99, 'Turbo Chili boosts top speed');
  w.player.item = 'bubble'; w.useItem(w.player);
  ok(w.player.shieldT > 0, 'Bubble Shield active');
  const blocked = w.hitKart(w.player, 'test');
  ok((blocked & EV.SHIELD_BLOCK) && w.player.spinT === 0, 'shield blocks a hit');
  const hit = w.hitKart(w.player, 'test');
  ok((hit & EV.HIT) && w.player.spinT > 0, 'unshielded hit spins kart');

  w.player.spinT = 0; w.player.item = 'peel';
  const before = w.hazards.length; w.useItem(w.player);
  ok(w.hazards.length === before + 1, 'Slip Peel drops a hazard');

  for (const k of w.karts.slice(1)) k.progress = w.player.progress - SEG_LEN * 20;
  const rival = w.karts[1];
  rival.progress = w.player.progress + SEG_LEN * 8; rival.z = wrapZ(w.track, w.player.z + SEG_LEN * 8); rival.x = 0.2;
  w.player.item = 'coconut'; w.useItem(w.player);
  ok(w.projectiles.length === 1 && w.projectiles[0].target === rival.i, 'Seeker Coconut locks kart ahead');
  let coconutHit = false;
  for (let i = 0; i < 60 * 3 && !coconutHit; i++) {
    rival.speed = MAX_SPEED * 0.5;
    coconutHit = Boolean(w.stepProjectiles(STEP) & EV.HIT);
  }
  ok(coconutHit && rival.spinT > 0, 'Seeker Coconut hits its target');
}

// Peel hazard spins a kart that runs over it
{
  const w = freshWorld(); w.state = 'race';
  const k = w.karts[2];
  k.speed = MAX_SPEED * 0.8; k.x = 0.1;
  w.hazards.push({ z: k.z, x: 0.1, t: 10, owner: 0 });
  const ev = w.checkHazard(k);
  ok((ev & EV.HIT) && k.spinT > 0, 'running over a peel spins the kart');
}

// Item weighting: back of field rolls stronger items more often
{
  const w = freshWorld();
  w.player.position = 8;
  let strongBack = 0; const N = 600;
  for (let i = 0; i < N; i++) { const id = w.rollItem(w.player); if (id === 'chili' || id === 'coconut') strongBack += 1; }
  w.player.position = 1;
  let strongFront = 0;
  for (let i = 0; i < N; i++) { const id = w.rollItem(w.player); if (id === 'chili' || id === 'coconut') strongFront += 1; }
  ok(strongBack > strongFront * 1.8, `comeback weighting (back ${strongBack} vs front ${strongFront})`);
}

// Difficulty actually changes AI pace
{
  const speeds = DIFFICULTIES.map((d, i) => {
    const w = new World(createRandom(11), TRACKS[0], d);
    w.state = 'race';
    const gas = { steer: 0, gas: true, brake: false, drift: false, item: false };
    for (let s = 0; s < 60 * 20; s++) {
      // keep player mid-pack so rubber-banding stays neutral-ish
      w.step(STEP, gas);
      w.player.x = 0;
    }
    void i;
    return w.karts.slice(1).reduce((sum, k) => sum + k.progress, 0) / 7;
  });
  ok(speeds[2] > speeds[1] && speeds[1] > speeds[0], `AI pace scales with difficulty (${speeds.map((s) => Math.round(s)).join(' < ')})`);
}

// Offroad slows the player; steering moves the kart
{
  const w = freshWorld(); w.state = 'race';
  w.player.progress = w.track.trackLength * 0.5; w.player.z = w.track.trackLength * 0.5;
  w.player.speed = MAX_SPEED; w.player.x = 1.8;
  for (let i = 0; i < 120; i++) w.step(STEP, { steer: 0, gas: true, brake: false, drift: false, item: false });
  ok(w.player.speed < MAX_SPEED * 0.55, `offroad caps speed (${Math.round(w.player.speed)})`);
  const w2 = freshWorld(); w2.state = 'race'; w2.player.progress = w2.track.trackLength * 0.5; w2.player.z = w2.track.trackLength * 0.5; w2.player.speed = MAX_SPEED * 0.8;
  const x0 = w2.player.x;
  for (let i = 0; i < 30; i++) w2.step(STEP, { steer: 1, gas: true, brake: false, drift: false, item: false });
  ok(w2.player.x > x0 + 0.3, 'steering moves kart right');
}

// Full simulated race finishes with a winner (autopilot player)
{
  const w = freshWorld(0);
  const gas = { steer: 0, gas: true, brake: false, drift: false, item: false };
  let steps = 0;
  while (w.state !== 'finished' && steps < 60 * 900) {
    const seg = w.segment(w.player.z + SEG_LEN * 14);
    gas.steer = Math.max(-1, Math.min(1, (-seg.curve * 0.14 - w.player.x) * 2.2));
    gas.item = Boolean(w.player.item) && steps % 90 === 0;
    w.step(STEP, gas);
    steps += 1;
  }
  ok(w.state === 'finished', `full race completes in ${(steps / 60).toFixed(0)}s sim`);
  ok(w.player.position >= 1 && w.player.position <= 8, `player classified ${ordinal(w.player.position)}`);
  console.log(`   race time ${formatTime(w.player.finishTime)}, position ${w.player.position}/8`);
}

// Shot scenes stage correctly
{
  const w = freshWorld();
  let scene = stageShot('cover', w);
  ok(scene.screen === 'race' && w.player.lap === 2 && w.player.position === 3, 'cover: lap 2, running 3rd');
  ok(w.player.boostT > 0 && w.player.item === 'chili', 'cover: boosting with item held');
  scene = stageShot('grid', w);
  ok(w.state === 'countdown' && w.karts.every((k) => k.speed === 0), 'grid: countdown on the grid');
  scene = stageShot('items', w);
  ok(w.player.shieldT > 0 && w.projectiles.length === 1 && w.hazards.length === 1, 'items: shield + coconut + peel live');
  scene = stageShot('finish', w);
  ok(scene.screen === 'results' && w.player.finished && w.player.position === 1, 'finish: player wins, podium data ready');
}

// Formatting helpers
ok(formatTime(84.6) === '1:24.6' && formatTime(9.25) === '0:09.3', 'formatTime');
ok(ordinal(1) === '1st' && ordinal(3) === '3rd' && ordinal(8) === '8th', 'ordinal');

console.log(`\nALL ${passed} CHECKS PASS`);
