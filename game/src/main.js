// Sunset Kart GP — boot + game loop + screen flow: title (track/difficulty select over a live
// demo race) -> countdown -> race -> results, with pause/restart/menu.
// ?seed=N fixes randomness. ?shot=cover|grid|items|finish stages a scene,
// paints twice and sets window.__shotReady for screenshots.
import { STEP, TRACKS, DIFFICULTIES, BEST_KEY, MAX_SPEED } from './config.js';
import { createRandom } from './random.js';
import { World, EV } from './world.js';
import { createInput, ACT } from './input.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const touchRoot = document.getElementById('touch');
const renderer = createRenderer(canvas);
const audio = createAudio();

let trackIdx = 0, diffIdx = 1;
let world = new World(createRandom(seed), TRACKS[trackIdx], DIFFICULTIES[diffIdx]);
let screen = 'title'; // title | race | pause | results
let best = readBest();
let demoT = 0;

function readBest() {
  try { return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0; } catch { return 0; }
}
function saveBest(v) {
  try { window.localStorage.setItem(BEST_KEY, String(v)); } catch { /* private mode */ }
}
function announce(msg) { status.textContent = msg; }

function newWorld() {
  world = new World(createRandom(seed + trackIdx * 7919 + diffIdx * 104729), TRACKS[trackIdx], DIFFICULTIES[diffIdx]);
}
function startRace() {
  newWorld();
  screen = 'race';
  announce(`Race on ${TRACKS[trackIdx].name}, ${DIFFICULTIES[diffIdx].name}. Countdown.`);
}
function toTitle() {
  newWorld();
  stageDemo();
  screen = 'title';
  announce('Sunset Kart GP. Choose a track and difficulty, press Enter to race.');
}
// Title backdrop: the field already racing, player on autopilot.
function stageDemo() {
  stageShot('cover', world);
  world.player.item = null;
  world.banner = ''; world.bannerT = 0;
  demoT = 0;
}
function autopilotInput() {
  const p = world.player;
  const seg = world.segment(p.z + 200 * 16);
  const targetX = Math.max(-0.7, Math.min(0.7, -seg.curve * 0.14));
  return {
    steer: Math.max(-1, Math.min(1, (targetX - p.x) * 2.2)),
    gas: true, brake: false,
    drift: Math.abs(seg.curve) > 3.4,
    item: false,
  };
}

function handleEvents(ev) {
  if (!ev) return;
  if (ev & EV.PICKUP) { audio.pickup(); announce(`Picked up ${world.player.item ?? 'item'}. Space to use.`); }
  if (ev & EV.BOOST) audio.boost();
  if (ev & EV.DRIFT_BOOST) audio.driftBoost();
  if (ev & EV.HIT) { audio.hit(); announce('Spun out!'); }
  if (ev & EV.BUMP) audio.bump();
  if (ev & EV.SHIELD_BLOCK) { audio.shieldBlock(); announce('Shield blocked the hit.'); }
  if (ev & EV.LAP) { audio.lap(); announce(`Lap ${world.player.lap}. Position ${world.player.position} of 8.`); }
  if (ev & EV.COUNT_GO) { audio.countBeep(true); announce('Go!'); }
  if (ev & EV.FINISH && world.player.finished) {
    audio.finish();
    screen = 'results';
    const t = world.player.finishTime;
    if (best === 0 || t < best) { best = t; saveBest(t); }
    announce(`Finished position ${world.player.position} of 8.`);
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  const paint = () => {
    renderer.draw(world, { screen: scene.screen, trackIdx, diffIdx, best, muted: false }, 12.5);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, touchRoot);
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) touchRoot.style.display = 'flex';
  stageDemo();
  let accumulator = 0, last = performance.now(), time = 0, lastCountShown = 99;

  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (screen !== 'title') return;
    const rects = renderer.cardRects();
    const hit = (r) => e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h;
    rects.tracks.forEach((r, i) => { if (hit(r)) { trackIdx = i; newWorld(); stageDemo(); } });
    rects.diffs.forEach((r, i) => { if (hit(r)) { diffIdx = i; newWorld(); stageDemo(); } });
  });
  window.addEventListener('keydown', () => audio.unlock(), { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'race') screen = 'pause';
  });

  function handleActions(actions) {
    if (actions & ACT.MUTE) { audio.toggleMute(); announce(audio.muted ? 'Muted.' : 'Sound on.'); }
    if (screen === 'title') {
      if (actions & ACT.LEFT) { trackIdx = (trackIdx + TRACKS.length - 1) % TRACKS.length; newWorld(); stageDemo(); }
      if (actions & ACT.RIGHT) { trackIdx = (trackIdx + 1) % TRACKS.length; newWorld(); stageDemo(); }
      if (actions & ACT.UP) { diffIdx = (diffIdx + DIFFICULTIES.length - 1) % DIFFICULTIES.length; newWorld(); stageDemo(); }
      if (actions & ACT.DOWN) { diffIdx = (diffIdx + 1) % DIFFICULTIES.length; newWorld(); stageDemo(); }
      if (actions & ACT.CONFIRM) { audio.unlock(); startRace(); }
    } else if (screen === 'race') {
      if (actions & ACT.PAUSE) { screen = 'pause'; announce('Paused.'); }
      else if (actions & ACT.RESTART) startRace();
    } else if (screen === 'pause') {
      if (actions & ACT.PAUSE || actions & ACT.CONFIRM) { screen = 'race'; announce('Racing.'); }
      else if (actions & ACT.RESTART) startRace();
      else if (actions & ACT.BACK) toTitle();
    } else if (screen === 'results') {
      if (actions & ACT.CONFIRM || actions & ACT.RESTART) startRace();
      else if (actions & ACT.PAUSE || actions & ACT.BACK) toTitle();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, 0.25);
    last = now;
    handleActions(input.takeActions());
    const inp = input.read();
    while (accumulator >= STEP) {
      accumulator -= STEP;
      time += STEP;
      if (screen === 'title') {
        demoT += STEP;
        world.step(STEP, autopilotInput());
        if (demoT > 26 || world.state === 'finished') stageDemo();
      } else if (screen === 'race') {
        const shown = Math.ceil(world.countT - 0.6);
        if (world.state === 'countdown' && shown !== lastCountShown && shown >= 1 && shown <= 3) {
          lastCountShown = shown; audio.countBeep(false);
        }
        handleEvents(world.step(STEP, inp));
        if (screen !== 'race') break;
      } else if (screen === 'results') {
        // Field keeps rolling behind the podium.
        world.step(STEP, { steer: 0, gas: true, brake: false, drift: false, item: false });
      }
    }
    const racing = screen === 'race' && world.state === 'race';
    audio.update(STEP, world.player.speed / MAX_SPEED, racing || screen === 'title');
    renderer.draw(world, { screen, trackIdx, diffIdx, best, muted: audio.muted }, time);
  }
  announce('Sunset Kart GP. Choose a track and difficulty, press Enter to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
