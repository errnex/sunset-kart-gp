// Race simulation: player kart, 7 AI rivals, drift/boost, items, laps,
// checkpoints, positions and finish. Pure logic (no DOM, no rendering).
import {
  SEG_LEN, ROAD_W, PLAYER_Z, LAPS, CHECKPOINTS_PER_LAP, MAX_SPEED, BOOST_SPEED,
  OFFROAD_SPEED, ACCEL, BRAKE, DECEL, CENTRIFUGAL, ITEMS, KARTS, clamp, overlap,
} from './config.js';
import { buildTrack, segmentAt, wrapZ, loopDelta } from './track.js';

export const EV = {
  PICKUP: 1, BOOST: 2, HIT: 4, LAP: 8, CHECKPOINT: 16, FINISH: 32,
  DRIFT_BOOST: 64, SHIELD_BLOCK: 128, COUNT_GO: 256, BUMP: 512,
};

function makeKart(i, isPlayer) {
  return {
    i, isPlayer, name: KARTS[i].name,
    z: 0, x: 0, speed: 0, steerVis: 0,
    lap: 1, checkpoint: 0, progress: 0, position: i + 1,
    item: null, boostT: 0, shieldT: 0, spinT: 0, finished: false, finishTime: 0,
    drift: 0, drifting: false, driftCharge: 0,
    // AI brain
    skill: 0.9, lane: 0, laneT: 0, itemT: 0, wobble: Math.random() * 6.28,
  };
}

export class World {
  constructor(rng, trackDef, difficulty) {
    this.rng = rng;
    this.difficulty = difficulty;
    this.track = buildTrack(trackDef, rng);
    this.reset();
  }

  reset() {
    const { rng, track } = this;
    for (const row of track.itemRows) for (const b of row.boxes) b.taken = 0;
    this.time = 0;
    this.state = 'countdown'; // countdown | race | finished
    this.countT = 3.6;
    this.countShown = 4;
    this.hazards = [];      // dropped slip peels {z,x,t}
    this.projectiles = [];  // seeker coconuts {z,x,speed,owner,target}
    this.particles = [];    // {z,x,y,vx,vy,t,kind,color}
    this.banner = '';       // transient centre text (LAP 2, FINAL LAP…)
    this.bannerT = 0;
    this.karts = KARTS.map((_, i) => makeKart(i, i === 0));
    this.player = this.karts[0];
    // Starting grid: two columns behind the line, player starts 8th (comeback fun)
    // in a real race; shots re-stage positions explicitly.
    const order = [1, 2, 3, 4, 5, 6, 7, 0];
    order.forEach((kartIdx, slot) => {
      const k = this.karts[kartIdx];
      const row = Math.floor(slot / 2), col = slot % 2;
      k.z = wrapZ(track, -row * SEG_LEN * 3.4 - SEG_LEN * 2.0 - slot * SEG_LEN * 0.18);
      k.x = col === 0 ? -0.42 : 0.42;
      k.lap = 1; k.checkpoint = 0;
      k.progress = -row * SEG_LEN * 3.4 - SEG_LEN * 2.0 - slot * SEG_LEN * 0.18;
      k.position = slot + 1;
      if (!k.isPlayer) {
        k.skill = this.difficulty.aiSkill * rng.range(0.9, 1.08) * (1 - slot * 0.008);
        k.lane = k.x; k.laneT = rng.range(1, 3); k.itemT = rng.range(4, 10);
      }
    });
    this.player.item = null;
    this.updatePositions();
  }

  // ---- helpers -----------------------------------------------------------
  segment(z) { return segmentAt(this.track, z); }
  speedPct(k) { return k.speed / MAX_SPEED; }
  maxSpeedFor(k) {
    let m = k.isPlayer ? MAX_SPEED : MAX_SPEED * this.difficulty.aiSpeed * (0.92 + k.skill * 0.13);
    if (k.boostT > 0) m = Math.max(m, BOOST_SPEED);
    if (Math.abs(k.x) > 1) m = Math.min(m, k.boostT > 0 ? BOOST_SPEED * 0.7 : OFFROAD_SPEED);
    if (k.spinT > 0) m = MAX_SPEED * 0.12;
    return m;
  }

  updatePositions() {
    const sorted = [...this.karts].sort((a, b) =>
      (b.finished - a.finished) || (a.finished && b.finished ? a.finishTime - b.finishTime : b.progress - a.progress));
    sorted.forEach((k, idx) => { k.position = idx + 1; });
    this.standings = sorted;
  }

  rollItem(kart) {
    const back = kart.position >= 5;
    let total = 0;
    for (const it of ITEMS) total += back ? it.weightBack : it.weightFront;
    let roll = this.rng.next() * total;
    for (const it of ITEMS) {
      roll -= back ? it.weightBack : it.weightFront;
      if (roll <= 0) return it.id;
    }
    return ITEMS[0].id;
  }

  // ---- items -------------------------------------------------------------
  useItem(kart) {
    if (!kart.item || kart.spinT > 0) return 0;
    const id = kart.item; kart.item = null;
    let ev = 0;
    if (id === 'chili') { kart.boostT = Math.max(kart.boostT, 1.7); ev |= EV.BOOST; }
    else if (id === 'bubble') { kart.shieldT = 7; }
    else if (id === 'peel') {
      this.hazards.push({ z: wrapZ(this.track, kart.z - SEG_LEN * 1.4), x: kart.x, t: 26, owner: kart.i });
    } else if (id === 'coconut') {
      // Seeker: locks the nearest kart ahead within ~55 segments.
      let target = null, best = SEG_LEN * 55;
      for (const other of this.karts) {
        if (other === kart || other.finished) continue;
        const d = loopDelta(this.track, kart.z, other.z) + (other.progress - kart.progress > this.track.trackLength / 2 ? -this.track.trackLength : 0);
        const ahead = other.progress - kart.progress;
        if (ahead > 0 && ahead < best) { best = ahead; target = other; }
        void d;
      }
      this.projectiles.push({
        z: wrapZ(this.track, kart.z + SEG_LEN), x: kart.x,
        speed: Math.max(kart.speed, MAX_SPEED * 0.8) + MAX_SPEED * 0.45,
        owner: kart.i, target: target ? target.i : -1, t: 6,
      });
    }
    return ev;
  }

  hitKart(kart, source) {
    if (kart.shieldT > 0) { kart.shieldT = 0; return EV.SHIELD_BLOCK; }
    if (kart.spinT > 0) return 0;
    kart.spinT = 1.25;
    kart.speed *= 0.28;
    kart.boostT = 0; kart.driftCharge = 0; kart.drifting = false;
    this.burst(kart, 'stars', '#ffd23c', 10);
    void source;
    return EV.HIT;
  }

  burst(kart, kind, color, n) {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        z: kart.z, x: kart.x, y: 0.4, vx: this.rng.range(-1.4, 1.4),
        vy: this.rng.range(1, 3.2), t: this.rng.range(0.4, 0.9), kind, color,
      });
    }
    if (this.particles.length > 260) this.particles.splice(0, this.particles.length - 260);
  }

  // ---- per-kart progress: checkpoints, laps, finish ----------------------
  advanceProgress(kart, dz) {
    const L = this.track.trackLength;
    const before = kart.progress;
    kart.progress += dz;
    // Checkpoint gates at quarter laps of the current lap.
    const lapBase = (kart.lap - 1) * L;
    const nextGate = lapBase + ((kart.checkpoint + 1) / CHECKPOINTS_PER_LAP) * L;
    let ev = 0;
    if (before < nextGate && kart.progress >= nextGate) {
      kart.checkpoint += 1;
      ev |= EV.CHECKPOINT;
      if (kart.checkpoint >= CHECKPOINTS_PER_LAP) {
        kart.checkpoint = 0;
        if (kart.lap >= LAPS) {
          if (!kart.finished) {
            kart.finished = true; kart.finishTime = this.time; ev |= EV.FINISH;
            if (kart.isPlayer) { this.state = 'finished'; this.banner = 'FINISH!'; this.bannerT = 3; }
          }
        } else {
          kart.lap += 1; ev |= EV.LAP;
          if (kart.isPlayer) {
            this.banner = kart.lap === LAPS ? 'FINAL LAP!' : `LAP ${kart.lap}`;
            this.bannerT = 2.2;
          }
        }
      }
    }
    return ev;
  }

  // ---- main step ----------------------------------------------------------
  // input: {steer:-1..1, gas:bool, brake:bool, drift:bool, item:bool(edge)}
  step(dt, input) {
    let ev = 0;
    if (this.bannerT > 0) this.bannerT -= dt;
    if (this.state === 'countdown') {
      this.countT -= dt;
      const shown = Math.ceil(this.countT - 0.6);
      if (shown !== this.countShown) {
        this.countShown = shown;
        if (shown <= 0) { this.state = 'race'; this.banner = 'GO!'; this.bannerT = 1.1; ev |= EV.COUNT_GO; }
      }
      // Karts rev on the grid; player can hold gas for a launch boost.
      this.player.steerVis = input.steer;
      this.updateParticles(dt);
      return ev;
    }
    this.time += dt;
    ev |= this.stepPlayer(dt, input);
    for (const k of this.karts) if (!k.isPlayer) ev |= this.stepAI(dt, k);
    ev |= this.stepProjectiles(dt);
    this.stepHazards(dt);
    this.stepItemBoxes(dt);
    this.updateParticles(dt);
    this.updatePositions();
    return ev;
  }

  stepPlayer(dt, input) {
    const p = this.player;
    let ev = 0;
    if (p.boostT > 0) p.boostT -= dt;
    if (p.shieldT > 0) p.shieldT -= dt;
    if (p.spinT > 0) p.spinT -= dt;
    const seg = this.segment(p.z + PLAYER_Z);
    const speedPct = this.speedPct(p);
    const dx = dt * 2.1 * Math.min(1, speedPct * 1.6 + 0.12);

    // Drift: hold drift + steer at speed to charge; release for a boost.
    const wantDrift = input.drift && Math.abs(input.steer) > 0.2 && speedPct > 0.42 && p.spinT <= 0;
    if (wantDrift) {
      if (!p.drifting) { p.drifting = true; p.drift = Math.sign(input.steer); p.driftCharge = 0; }
      p.driftCharge = Math.min(1.6, p.driftCharge + dt);
      if (this.rng.chance(0.75)) this.burst(p, 'smoke', p.driftCharge > 0.9 ? '#ffb020' : '#ffffff', 1);
    } else if (p.drifting) {
      p.drifting = false;
      if (p.driftCharge > 0.45) {
        p.boostT = Math.max(p.boostT, 0.55 + p.driftCharge * 0.75);
        ev |= EV.DRIFT_BOOST;
        this.burst(p, 'flame', '#ff8a3c', 8);
      }
      p.driftCharge = 0; p.drift = 0;
    }

    const steerPower = p.drifting ? 1.45 : 1;
    p.x += input.steer * dx * steerPower;
    p.x -= dx * speedPct * seg.curve * CENTRIFUGAL * (p.drifting ? 0.55 : 1);
    p.steerVis += ((p.drifting ? p.drift * 1.15 : input.steer) - p.steerVis) * Math.min(1, dt * 10);
    p.x = clamp(p.x, -2.6, 2.6);

    const max = this.maxSpeedFor(p);
    if (input.gas && p.spinT <= 0) p.speed += ACCEL * (p.boostT > 0 ? 1.5 : 1) * dt;
    else if (input.brake) p.speed += BRAKE * dt;
    else p.speed += DECEL * dt;
    if (Math.abs(p.x) > 1 && p.speed > OFFROAD_SPEED && p.boostT <= 0) p.speed += DECEL * 1.6 * dt;
    p.speed = clamp(p.speed, 0, Math.max(max, p.speed - MAX_SPEED * dt * 0.55));
    if (p.speed > max) p.speed = Math.max(max, p.speed - MAX_SPEED * 0.5 * dt);

    if (input.item) ev |= this.useItem(p);

    const dz = p.speed * dt;
    p.z = wrapZ(this.track, p.z + dz);
    ev |= this.advanceProgress(p, dz);
    ev |= this.collideKarts(p, dt);
    ev |= this.checkPickup(p);
    ev |= this.checkHazard(p);
    if (p.boostT > 0 && this.rng.chance(0.8)) this.burst(p, 'flame', '#ff6b35', 1);
    return ev;
  }

  stepAI(dt, k) {
    let ev = 0;
    if (k.boostT > 0) k.boostT -= dt;
    if (k.shieldT > 0) k.shieldT -= dt;
    if (k.spinT > 0) k.spinT -= dt;
    const seg = this.segment(k.z);
    const ahead = this.segment(k.z + SEG_LEN * 14);

    // Target speed: skill, curve caution, mild rubber-banding toward player.
    let target = this.maxSpeedFor(k);
    const curveLoad = Math.abs(ahead.curve);
    target *= clamp(1 - Math.max(0, curveLoad - 1.6) * 0.055 * (1.15 - k.skill), 0.72, 1);
    const gap = k.progress - this.player.progress;
    const rubber = this.difficulty.rubber;
    if (gap > SEG_LEN * 60) target *= 1 - rubber;
    else if (gap < -SEG_LEN * 60) target *= 1 + rubber;
    if (k.finished) target = MAX_SPEED * 0.55;
    const rate = (k.speed < target ? ACCEL * (0.72 + k.skill * 0.3) : -BRAKE * 0.7) * dt;
    k.speed = clamp(k.speed + clamp(target - k.speed, -rate, rate), 0, BOOST_SPEED);

    // Lane choice: racing line through curves + wander + hazard avoidance.
    k.laneT -= dt;
    if (k.laneT <= 0) { k.laneT = this.rng.range(1.6, 4); k.lane = this.rng.range(-0.62, 0.62); }
    let wantX = clamp(k.lane - ahead.curve * 0.09, -0.85, 0.85);
    for (const h of this.hazards) {
      const d = loopDelta(this.track, k.z, h.z);
      if (d > 0 && d < SEG_LEN * 10 && Math.abs(h.x - k.x) < 0.4) wantX = clamp(h.x + (k.x >= h.x ? 0.75 : -0.75), -0.9, 0.9);
    }
    // Avoid rear-ending a slower kart directly ahead.
    for (const other of this.karts) {
      if (other === k) continue;
      const d = other.progress - k.progress;
      if (d > 0 && d < SEG_LEN * 3.2 && Math.abs(other.x - k.x) < 0.42) {
        wantX = clamp(other.x + (k.x >= other.x ? 0.8 : -0.8), -0.95, 0.95);
        if (other.speed < k.speed) k.speed = Math.max(other.speed * 0.98, k.speed - MAX_SPEED * dt * 0.8);
      }
    }
    const steerRate = dt * (1.1 + k.skill);
    k.x += clamp(wantX - k.x, -steerRate, steerRate);
    k.x -= dt * this.speedPct(k) * seg.curve * CENTRIFUGAL * 0.82;
    k.x = clamp(k.x, -1.35, 1.35);
    k.steerVis += (clamp((wantX - k.x) * 2.2, -1, 1) - k.steerVis) * Math.min(1, dt * 6);
    k.drifting = Math.abs(seg.curve) > 3.1 && this.speedPct(k) > 0.6;
    k.drift = Math.sign(seg.curve);

    // AI item use on a timer.
    k.itemT -= dt;
    if (k.item && k.itemT <= 0) { ev |= this.useItem(k); k.itemT = this.rng.range(5, 11); }

    const dz = k.speed * dt;
    k.z = wrapZ(this.track, k.z + dz);
    ev |= this.advanceProgress(k, dz);
    ev |= this.checkPickup(k);
    ev |= this.checkHazard(k);
    if (k.boostT > 0 && this.rng.chance(0.5)) this.burst(k, 'flame', '#ff6b35', 1);
    return ev;
  }

  collideKarts(p, dt) {
    let ev = 0;
    for (const other of this.karts) {
      if (other === p) continue;
      const d = other.progress - p.progress;
      if (Math.abs(d) < SEG_LEN * 1.15 && overlap(p.x, 0.62, other.x, 0.62, 0.92)) {
        const push = p.x >= other.x ? 1 : -1;
        p.x = clamp(p.x + push * dt * 2.4, -2.6, 2.6);
        other.x = clamp(other.x - push * dt * 1.2, -1.4, 1.4);
        if (d > 0 && p.speed > other.speed) p.speed = Math.max(other.speed * 0.96, p.speed - MAX_SPEED * dt * 1.4);
        if (Math.abs(p.speed - other.speed) > MAX_SPEED * 0.22) ev |= EV.BUMP;
      }
    }
    return ev;
  }

  checkPickup(kart) {
    if (kart.item) return 0;
    const seg = this.segment(kart.z);
    const row = seg.itemRow || this.segment(kart.z + SEG_LEN * 0.6).itemRow;
    if (!row) return 0;
    for (const box of row.boxes) {
      if (box.taken <= 0 && Math.abs(box.x - kart.x) < 0.34) {
        box.taken = 6;
        kart.item = this.rollItem(kart);
        kart.itemT = this.rng.range(3.5, 8);
        if (kart.isPlayer) { this.banner = ''; return EV.PICKUP; }
        return 0;
      }
    }
    return 0;
  }

  checkHazard(kart) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (h.owner === kart.i && this.time < 1) continue;
      const d = Math.abs(loopDelta(this.track, kart.z, h.z));
      if (d < SEG_LEN * 0.8 && Math.abs(h.x - kart.x) < 0.3 && kart.speed > MAX_SPEED * 0.18) {
        this.hazards.splice(i, 1);
        return this.hitKart(kart, 'peel');
      }
    }
    return 0;
  }

  stepHazards(dt) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      this.hazards[i].t -= dt;
      if (this.hazards[i].t <= 0) this.hazards.splice(i, 1);
    }
  }
  stepItemBoxes(dt) {
    for (const row of this.track.itemRows) for (const b of row.boxes) if (b.taken > 0) b.taken -= dt;
  }

  stepProjectiles(dt) {
    let ev = 0;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.t -= dt;
      const dz = pr.speed * dt;
      pr.z = wrapZ(this.track, pr.z + dz);
      const target = pr.target >= 0 ? this.karts[pr.target] : null;
      if (target) pr.x += clamp(target.x - pr.x, -dt * 2.6, dt * 2.6);
      let dead = pr.t <= 0;
      for (const k of this.karts) {
        if (k.i === pr.owner || k.finished) continue;
        const d = Math.abs(loopDelta(this.track, k.z, pr.z));
        if (d < SEG_LEN * 1.1 && Math.abs(k.x - pr.x) < 0.42) {
          ev |= this.hitKart(k, 'coconut');
          dead = true;
          break;
        }
      }
      if (dead) this.projectiles.splice(i, 1);
    }
    return ev;
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 4.5 * dt;
      if (p.y < 0) p.y = 0;
      if (p.t <= 0) this.particles.splice(i, 1);
    }
  }

  // Results rows for the podium screen; unfinished karts ranked by progress.
  results() {
    this.updatePositions();
    return this.standings.map((k) => ({
      name: k.name, isPlayer: k.isPlayer, position: k.position,
      time: k.finished ? k.finishTime : null, lap: k.lap,
    }));
  }
}
export { ROAD_W };
