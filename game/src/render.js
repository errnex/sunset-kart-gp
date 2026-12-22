// Canvas renderer: pseudo-3D sunset road, procedural sprites and karts,
// icon/number HUD. Cover rule: first screen = one focal race scene, warm
// palette, at most ~12 short labels — HUD is numbers and icons, never prose.
import {
  SEG_LEN, ROAD_W, RUMBLE, DRAW_DIST, CAM_H, CAM_DEPTH, PLAYER_Z,
  LAPS, MAX_SPEED, TRACKS, DIFFICULTIES, KARTS, ITEMS, clamp, formatTime, ordinal,
} from './config.js';
import { segmentAt, wrapZ, loopDelta } from './track.js';

function poly(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 1280, H = 720;
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---- sky, sea, distant scenery -----------------------------------------
  function drawSky(pal, curveShift, time) {
    const horizon = H * 0.46;
    const grad = ctx.createLinearGradient(0, 0, 0, horizon * 1.15);
    grad.addColorStop(0, pal.skyTop); grad.addColorStop(0.55, pal.skyMid); grad.addColorStop(1, pal.skyLow);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, horizon + 2);
    // Sun with glow, slightly right of centre — the focal warm disc.
    const sunX = W * 0.63 - curveShift * 14, sunY = horizon * 0.72, sunR = H * 0.085;
    const glow = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 4.2);
    glow.addColorStop(0, 'rgba(255,214,110,0.85)'); glow.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = glow; ctx.fillRect(sunX - sunR * 4.2, sunY - sunR * 4.2, sunR * 8.4, sunR * 8.4);
    ctx.fillStyle = pal.sun;
    ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,240,0.9)';
    ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 0.72, 0, 6.29); ctx.fill();
    // Clouds: warm-edged puffs drifting slowly.
    ctx.fillStyle = 'rgba(255,205,180,0.75)';
    for (let i = 0; i < 7; i++) {
      const cx = ((i * 0.17 + 0.05) * W - curveShift * (10 + i * 3) + Math.sin(time * 0.05 + i) * 6 + W) % (W + 240) - 120;
      const cy = H * (0.07 + (i % 3) * 0.075), s = H * (0.028 + (i % 4) * 0.008);
      for (const [ox, oy, r] of [[0, 0, 1], [-1.5, 0.25, 0.72], [1.5, 0.22, 0.8], [0.6, -0.4, 0.66]]) {
        ctx.beginPath(); ctx.ellipse(cx + ox * s * 1.6, cy + oy * s, s * 1.9 * r, s * 0.62 * r, 0, 0, 6.29); ctx.fill();
      }
    }
    // Birds.
    ctx.strokeStyle = 'rgba(60,30,60,0.75)'; ctx.lineWidth = Math.max(1.6, H * 0.0026); ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const bx = W * (0.14 + i * 0.07) - curveShift * 8, by = H * (0.13 + (i % 2) * 0.035) + Math.sin(time * 2 + i * 1.7) * 3;
      const flap = Math.sin(time * 6 + i * 2.1) * H * 0.006, s = H * 0.014;
      ctx.beginPath();
      ctx.moveTo(bx - s, by - flap); ctx.quadraticCurveTo(bx - s * 0.3, by + s * 0.35, bx, by);
      ctx.quadraticCurveTo(bx + s * 0.3, by + s * 0.35, bx + s, by - flap);
      ctx.stroke();
    }
    // Distant hills + island silhouette.
    for (const [color, base, amp, phase] of [[pal.hill, 0.012, 0.055, 0], [pal.hill2, 0.004, 0.038, 2.2]]) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(0, horizon + 2);
      for (let x = 0; x <= W; x += W / 28) {
        const y = horizon - H * base - Math.abs(Math.sin(x / W * 5.1 + phase + curveShift * 0.12)) * H * amp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, horizon + 2); ctx.closePath(); ctx.fill();
    }
    // Sea band left+right of the road corridor with sun glitter.
    ctx.fillStyle = pal.sea; ctx.fillRect(0, horizon, W, H - horizon);
    ctx.fillStyle = pal.seaHi;
    for (let i = 0; i < 46; i++) {
      const yy = horizon + 4 + ((i * 37) % Math.max(10, H * 0.2));
      const xx = (i * 173 + Math.sin(time * 1.4 + i) * 14 + W) % W;
      const len = 14 + (i % 5) * 12;
      ctx.globalAlpha = 0.16 + (i % 4) * 0.07;
      ctx.fillRect(xx, yy, len, 2.2);
    }
    ctx.globalAlpha = 1;
    return horizon;
  }

  // ---- procedural sprites --------------------------------------------------
  function drawPalm(x, y, s, lean) {
    ctx.strokeStyle = '#7a4a2b'; ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, s * 0.09);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + lean * s * 0.3, y - s * 0.62, x + lean * s * 0.62, y - s * 1.12); ctx.stroke();
    const tx = x + lean * s * 0.62, ty = y - s * 1.12;
    ctx.strokeStyle = '#2e8b57'; ctx.lineWidth = Math.max(1.6, s * 0.055);
    for (let i = 0; i < 7; i++) {
      const a = -2.7 + i * 0.52;
      ctx.beginPath(); ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx + Math.cos(a) * s * 0.55, ty + Math.sin(a) * s * 0.5 - s * 0.18,
        tx + Math.cos(a) * s * 0.95, ty + Math.sin(a) * s * 0.72 + s * 0.22);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a5a33';
    for (const o of [-0.12, 0.1]) { ctx.beginPath(); ctx.arc(tx + o * s, ty + s * 0.09, s * 0.09, 0, 6.29); ctx.fill(); }
  }
  function drawSprite(kind, x, y, s, pal, time) {
    if (s < 3) return;
    switch (kind) {
      case 'palm': drawPalm(x, y, s * 1.25, x < W / 2 ? 0.55 : -0.55); break;
      case 'umbrella': {
        ctx.strokeStyle = '#8a6a4a'; ctx.lineWidth = Math.max(1.5, s * 0.05);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s * 0.1, y - s * 0.85); ctx.stroke();
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i % 2 ? '#ff6b4a' : '#fff3e0';
          ctx.beginPath(); ctx.moveTo(x + s * 0.1, y - s * 0.92);
          const a1 = Math.PI + (i / 6) * Math.PI, a2 = Math.PI + ((i + 1) / 6) * Math.PI;
          ctx.lineTo(x + s * 0.1 + Math.cos(a1) * s * 0.85, y - s * 0.92 - Math.sin(a1) * s * 0.42);
          ctx.lineTo(x + s * 0.1 + Math.cos(a2) * s * 0.85, y - s * 0.92 - Math.sin(a2) * s * 0.42);
          ctx.closePath(); ctx.fill();
        }
        break;
      }
      case 'sign': {
        ctx.fillStyle = '#6e4630'; ctx.fillRect(x - s * 0.045, y - s * 0.95, s * 0.09, s * 0.95);
        ctx.fillStyle = '#ffb020'; rr(ctx, x - s * 0.42, y - s * 1.3, s * 0.84, s * 0.42, s * 0.08); ctx.fill();
        ctx.strokeStyle = '#7a3b12'; ctx.lineWidth = Math.max(1.4, s * 0.045);
        ctx.beginPath(); ctx.moveTo(x - s * 0.24, y - s * 1.09); ctx.lineTo(x + s * 0.2, y - s * 1.09);
        ctx.lineTo(x + s * 0.05, y - s * 1.22); ctx.moveTo(x + s * 0.2, y - s * 1.09); ctx.lineTo(x + s * 0.05, y - s * 0.96); ctx.stroke();
        break;
      }
      case 'lamp': {
        ctx.strokeStyle = '#3d3654'; ctx.lineWidth = Math.max(1.6, s * 0.055);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 1.5); ctx.lineTo(x + (x < W / 2 ? s * 0.4 : -s * 0.4), y - s * 1.58); ctx.stroke();
        const lx = x + (x < W / 2 ? s * 0.42 : -s * 0.42);
        const g = ctx.createRadialGradient(lx, y - s * 1.58, 1, lx, y - s * 1.58, s * 0.42);
        g.addColorStop(0, 'rgba(255,220,150,0.95)'); g.addColorStop(1, 'rgba(255,180,90,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, y - s * 1.58, s * 0.42, 0, 6.29); ctx.fill();
        break;
      }
      case 'rock': {
        ctx.fillStyle = '#8d7d8a';
        ctx.beginPath();
        ctx.moveTo(x - s * 0.55, y); ctx.lineTo(x - s * 0.3, y - s * 0.52); ctx.lineTo(x + s * 0.08, y - s * 0.78);
        ctx.lineTo(x + s * 0.48, y - s * 0.4); ctx.lineTo(x + s * 0.6, y); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,210,170,0.5)';
        ctx.beginPath(); ctx.moveTo(x - s * 0.3, y - s * 0.52); ctx.lineTo(x + s * 0.08, y - s * 0.78); ctx.lineTo(x + s * 0.2, y - s * 0.3); ctx.lineTo(x - s * 0.05, y - s * 0.18); ctx.closePath(); ctx.fill();
        break;
      }
      case 'lighthouse': {
        const w = s * 0.42, h = s * 2.1;
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = i % 2 ? '#e63b2e' : '#fff6ea';
          const t0 = i / 5, t1 = (i + 1) / 5;
          poly(ctx, x - w * (1 - t0 * 0.35), y - h * t0, x + w * (1 - t0 * 0.35), y - h * t0,
            x + w * (1 - t1 * 0.35), y - h * t1, x - w * (1 - t1 * 0.35), y - h * t1, ctx.fillStyle);
        }
        ctx.fillStyle = '#3d3654'; ctx.fillRect(x - w * 0.5, y - h - s * 0.34, w, s * 0.36);
        const beam = 0.5 + 0.5 * Math.sin(time * 1.6);
        ctx.fillStyle = `rgba(255,240,180,${0.25 + beam * 0.4})`;
        ctx.beginPath(); ctx.arc(x, y - h - s * 0.16, s * 0.2, 0, 6.29); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x, y - h - s * 0.16);
        ctx.lineTo(x + s * 2.6, y - h - s * 0.75); ctx.lineTo(x + s * 2.6, y - h + s * 0.3); ctx.closePath();
        ctx.fillStyle = `rgba(255,240,180,${0.1 + beam * 0.12})`; ctx.fill();
        break;
      }
      case 'grandstand': {
        const w = s * 2.1, h = s * 1.0;
        ctx.fillStyle = '#4a3a5e'; ctx.fillRect(x - w / 2, y - h, w, h);
        const crowd = ['#ffd23c', '#ff6b9d', '#7ac74f', '#3c8dff', '#fff3e0', '#ff8a3c'];
        for (let r = 0; r < 4; r++) for (let c = 0; c < 16; c++) {
          ctx.fillStyle = crowd[(r * 7 + c * 3) % crowd.length];
          const bounce = Math.sin(time * 5 + c * 1.3 + r) * s * 0.016;
          ctx.beginPath(); ctx.arc(x - w / 2 + (c + 0.5) * (w / 16), y - h + (r + 0.6) * (h / 4.6) + bounce, s * 0.055, 0, 6.29); ctx.fill();
        }
        ctx.fillStyle = '#e63b2e';
        poly(ctx, x - w * 0.56, y - h, x + w * 0.56, y - h, x + w * 0.44, y - h - s * 0.34, x - w * 0.44, y - h - s * 0.34, '#e63b2e');
        break;
      }
      case 'volcano': {
        ctx.fillStyle = pal.hill2;
        ctx.beginPath(); ctx.moveTo(x - s * 1.7, y); ctx.lineTo(x - s * 0.34, y - s * 2.0);
        ctx.lineTo(x + s * 0.34, y - s * 2.0); ctx.lineTo(x + s * 1.7, y); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ff6b35';
        ctx.beginPath(); ctx.ellipse(x, y - s * 2.0, s * 0.36, s * 0.12, 0, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(255,140,60,0.85)';
        ctx.beginPath(); ctx.moveTo(x - s * 0.1, y - s * 1.95); ctx.lineTo(x + s * 0.16, y - s * 1.95);
        ctx.lineTo(x + s * 0.34, y - s * 0.9); ctx.lineTo(x + s * 0.05, y - s * 0.9); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,220,200,0.55)';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath(); ctx.arc(x + Math.sin(time * 0.7 + i * 2) * s * 0.2, y - s * (2.25 + i * 0.34), s * (0.2 + i * 0.13), 0, 6.29); ctx.fill();
        }
        break;
      }
      case 'gantry': {
        // Start/finish arch spanning the road (drawn centred, s = road half width).
        const top = y - s * 0.78;
        ctx.fillStyle = '#3d3654';
        ctx.fillRect(x - s * 1.14, top, s * 0.09, s * 0.78);
        ctx.fillRect(x + s * 1.05, top, s * 0.09, s * 0.78);
        ctx.fillStyle = '#ff5a3c'; rr(ctx, x - s * 1.2, top - s * 0.3, s * 2.4, s * 0.34, s * 0.06); ctx.fill();
        const cell = (s * 2.4) / 16;
        for (let i = 0; i < 16; i++) for (let r = 0; r < 2; r++) {
          ctx.fillStyle = (i + r) % 2 ? '#26213a' : '#fff6ea';
          ctx.fillRect(x - s * 1.2 + i * cell, top - s * 0.3 + r * s * 0.085, cell, s * 0.085);
        }
        ctx.fillStyle = '#fff6ea';
        ctx.font = `900 ${Math.max(9, s * 0.17)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('SUNSET GP', x, top - s * 0.045);
        break;
      }
      default: break;
    }
  }

  // ---- karts (rear 3/4 view, procedural) -----------------------------------
  function drawKart(kart, x, y, s, time) {
    // s = kart width in px. y = ground contact.
    const c = KARTS[kart.i];
    const spin = kart.spinT > 0 ? Math.sin((1.25 - kart.spinT) * 14) * 0.5 : 0;
    const lean = clamp(kart.steerVis, -1.2, 1.2) * 0.1 + spin;
    const bob = Math.sin(time * 22 + kart.i * 2.4) * s * 0.008 * (kart.speed / MAX_SPEED);
    ctx.save();
    ctx.translate(x, y + bob);
    ctx.rotate(lean);
    // shadow
    ctx.fillStyle = 'rgba(40,16,40,0.38)';
    ctx.beginPath(); ctx.ellipse(0, s * 0.02, s * 0.56, s * 0.11, 0, 0, 6.29); ctx.fill();
    // boost flames
    if (kart.boostT > 0) {
      for (const side of [-1, 1]) {
        const fl = s * (0.34 + Math.random() * 0.22);
        const g = ctx.createLinearGradient(0, -s * 0.16, 0, -s * 0.16 + fl);
        g.addColorStop(0, '#fff3b0'); g.addColorStop(0.4, '#ff8a3c'); g.addColorStop(1, 'rgba(230,59,46,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(side * s * 0.17 - s * 0.07, -s * 0.17);
        ctx.lineTo(side * s * 0.17 + s * 0.07, -s * 0.17);
        ctx.lineTo(side * s * 0.17, -s * 0.17 + fl);
        ctx.closePath(); ctx.fill();
      }
    }
    // rear wheels
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#26213a';
      rr(ctx, side * s * 0.5 - s * 0.13, -s * 0.34, s * 0.26, s * 0.36, s * 0.09); ctx.fill();
      ctx.fillStyle = '#4a4258';
      rr(ctx, side * s * 0.5 - s * 0.085, -s * 0.28, s * 0.17, s * 0.24, s * 0.06); ctx.fill();
      ctx.fillStyle = c.accent;
      ctx.beginPath(); ctx.arc(side * s * 0.5, -s * 0.16, s * 0.055, 0, 6.29); ctx.fill();
      // front wheels peeking out
      ctx.fillStyle = '#26213a';
      rr(ctx, side * s * 0.44 - s * 0.09, -s * 0.52, s * 0.18, s * 0.26, s * 0.07); ctx.fill();
    }
    // body: nose cone + side pods + rear deck
    ctx.fillStyle = shade(c.body, 0.82);
    poly(ctx, -s * 0.3, -s * 0.62, s * 0.3, -s * 0.62, s * 0.42, -s * 0.3, -s * 0.42, -s * 0.3, shade(c.body, 0.82));
    ctx.fillStyle = c.body;
    rr(ctx, -s * 0.46, -s * 0.46, s * 0.92, s * 0.34, s * 0.13); ctx.fill();
    ctx.fillStyle = shade(c.body, 1.18);
    rr(ctx, -s * 0.46, -s * 0.46, s * 0.92, s * 0.13, s * 0.06); ctx.fill();
    // racing stripe + number roundel
    ctx.fillStyle = c.accent;
    ctx.fillRect(-s * 0.07, -s * 0.46, s * 0.14, s * 0.34);
    ctx.fillStyle = '#fff6ea';
    ctx.beginPath(); ctx.arc(0, -s * 0.29, s * 0.115, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#26213a';
    ctx.font = `900 ${s * 0.15}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(kart.i + 1), 0, -s * 0.285);
    // exhausts
    ctx.fillStyle = '#8d8fa3';
    for (const side of [-1, 1]) { rr(ctx, side * s * 0.17 - s * 0.055, -s * 0.22, s * 0.11, s * 0.1, s * 0.03); ctx.fill(); }
    // seat + driver torso/arms
    ctx.fillStyle = '#3d3654';
    rr(ctx, -s * 0.24, -s * 0.78, s * 0.48, s * 0.4, s * 0.1); ctx.fill();
    ctx.fillStyle = shade(c.body, 0.92);
    rr(ctx, -s * 0.2, -s * 0.82, s * 0.4, s * 0.36, s * 0.12); ctx.fill();
    ctx.strokeStyle = shade(c.body, 0.8); ctx.lineWidth = s * 0.11; ctx.lineCap = 'round';
    const wheelTurn = clamp(kart.steerVis, -1, 1) * s * 0.05;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * s * 0.18, -s * 0.72);
      ctx.quadraticCurveTo(side * s * 0.34, -s * 0.66, side * s * 0.2 + wheelTurn, -s * 0.56); ctx.stroke();
      ctx.fillStyle = c.skin;
      ctx.beginPath(); ctx.arc(side * s * 0.2 + wheelTurn, -s * 0.56, s * 0.055, 0, 6.29); ctx.fill();
    }
    // steering wheel
    ctx.strokeStyle = '#26213a'; ctx.lineWidth = s * 0.045;
    ctx.beginPath(); ctx.ellipse(wheelTurn, -s * 0.57, s * 0.17, s * 0.1, 0, 0, 6.29); ctx.stroke();
    // helmet with visor stripe + spoiler behind
    ctx.fillStyle = shade(c.body, 0.75);
    rr(ctx, -s * 0.4, -s * 0.98, s * 0.8, s * 0.09, s * 0.04); ctx.fill();
    ctx.fillRect(-s * 0.36, -s * 0.98, s * 0.07, s * 0.24);
    ctx.fillRect(s * 0.29, -s * 0.98, s * 0.07, s * 0.24);
    const hg = ctx.createRadialGradient(-s * 0.08, -s * 0.98, s * 0.05, 0, -s * 0.86, s * 0.3);
    hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.35, c.helmet); hg.addColorStop(1, shade(c.helmet, 0.78));
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(0, -s * 0.86, s * 0.235, 0, 6.29); ctx.fill();
    ctx.fillStyle = c.body;
    ctx.beginPath(); ctx.arc(0, -s * 0.86, s * 0.235, Math.PI * 1.12, Math.PI * 1.88); ctx.lineTo(0, -s * 0.86); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.accent;
    ctx.fillRect(-s * 0.045, -s * 1.09, s * 0.09, s * 0.2);
    // shield bubble
    if (kart.shieldT > 0) {
      ctx.strokeStyle = 'rgba(120,230,255,0.9)'; ctx.lineWidth = Math.max(2, s * 0.03);
      ctx.fillStyle = 'rgba(120,220,255,0.16)';
      ctx.beginPath(); ctx.ellipse(0, -s * 0.52, s * 0.68, s * 0.62, 0, 0, 6.29); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.ellipse(-s * 0.34, -s * 0.88, s * 0.13, s * 0.07, -0.6, 0, 6.29); ctx.fill();
    }
    // spin stars
    if (kart.spinT > 0) {
      ctx.fillStyle = '#ffd23c';
      for (let i = 0; i < 3; i++) {
        const a = time * 9 + i * 2.09;
        const sx = Math.cos(a) * s * 0.34, sy = -s * 1.18 + Math.sin(a) * s * 0.08;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
        ctx.beginPath();
        for (let p = 0; p < 10; p++) {
          const r = p % 2 ? s * 0.035 : s * 0.085, aa = (p / 10) * 6.283;
          ctx[p ? 'lineTo' : 'moveTo'](Math.cos(aa) * r, Math.sin(aa) * r);
        }
        ctx.closePath(); ctx.fill(); ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawItemIcon(id, x, y, s) {
    ctx.save(); ctx.translate(x, y);
    if (id === 'chili') {
      ctx.fillStyle = '#e63b2e';
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, -s * 0.34);
      ctx.quadraticCurveTo(s * 0.42, -s * 0.1, s * 0.16, s * 0.38);
      ctx.quadraticCurveTo(s * 0.02, s * 0.46, -s * 0.06, s * 0.3);
      ctx.quadraticCurveTo(-s * 0.34, -s * 0.05, -s * 0.1, -s * 0.34);
      ctx.fill();
      ctx.strokeStyle = '#2e8b57'; ctx.lineWidth = s * 0.11; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-s * 0.08, -s * 0.34); ctx.quadraticCurveTo(s * 0.05, -s * 0.52, s * 0.26, -s * 0.5); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(-s * 0.08, -s * 0.08, s * 0.07, s * 0.16, 0.4, 0, 6.29); ctx.fill();
    } else if (id === 'bubble') {
      const g = ctx.createRadialGradient(-s * 0.14, -s * 0.16, s * 0.05, 0, 0, s * 0.46);
      g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.4, 'rgba(140,230,255,0.55)'); g.addColorStop(1, 'rgba(57,194,215,0.75)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.44, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#39c2d7'; ctx.lineWidth = s * 0.05; ctx.stroke();
    } else if (id === 'peel') {
      ctx.fillStyle = '#f2c230';
      for (const a of [-0.9, -0.3, 0.35, 0.95]) {
        ctx.save(); ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, s * 0.34);
        ctx.quadraticCurveTo(s * 0.16, -s * 0.05, s * 0.05, -s * 0.42);
        ctx.quadraticCurveTo(-s * 0.1, -s * 0.02, 0, s * 0.34);
        ctx.fill(); ctx.restore();
      }
      ctx.fillStyle = '#c9962a'; ctx.fillRect(-s * 0.05, s * 0.3, s * 0.1, s * 0.14);
    } else if (id === 'coconut') {
      ctx.fillStyle = '#8a5a33';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#6e4630';
      for (const [ox, oy] of [[-0.14, -0.1], [0.14, -0.1], [0, 0.1]]) {
        ctx.beginPath(); ctx.arc(ox * s, oy * s, s * 0.075, 0, 6.29); ctx.fill();
      }
      ctx.strokeStyle = '#2e8b57'; ctx.lineWidth = s * 0.09; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, -s * 0.4); ctx.quadraticCurveTo(s * 0.2, -s * 0.56, s * 0.38, -s * 0.48); ctx.stroke();
    }
    ctx.restore();
  }

  function drawItemBox(x, y, s, time, seed) {
    const bobY = Math.sin(time * 3.2 + seed) * s * 0.08;
    const spin = Math.abs(Math.sin(time * 2.4 + seed));
    ctx.save(); ctx.translate(x, y + bobY);
    ctx.fillStyle = 'rgba(40,16,40,0.3)';
    ctx.beginPath(); ctx.ellipse(0, s * 0.62 - bobY, s * 0.42, s * 0.1, 0, 0, 6.29); ctx.fill();
    const w = s * (0.55 + spin * 0.45);
    const g = ctx.createLinearGradient(-w / 2, -s / 2, w / 2, s / 2);
    g.addColorStop(0, '#7ee8fa'); g.addColorStop(0.5, '#39c2d7'); g.addColorStop(1, '#1d7fa8');
    ctx.fillStyle = g;
    rr(ctx, -w / 2, -s / 2, w, s, s * 0.16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1.5, s * 0.05); ctx.stroke();
    ctx.fillStyle = '#fff6ea';
    ctx.font = `900 ${s * 0.62}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, s * 0.03);
    ctx.restore();
  }

  // ---- road + world ---------------------------------------------------------
  function project(p, camX, camY, camZ) {
    p.camera.x = (p.world.x || 0) - camX;
    p.camera.y = (p.world.y || 0) - camY;
    p.camera.z = (p.world.z || 0) - camZ;
    p.screen.scale = CAM_DEPTH / Math.max(1, p.camera.z);
    p.screen.x = Math.round(W / 2 + (p.screen.scale * p.camera.x * W) / 2);
    p.screen.y = Math.round(H / 2 - (p.screen.scale * p.camera.y * H) / 2);
    p.screen.w = Math.round((p.screen.scale * ROAD_W * W) / 2);
  }

  function drawWorld(world, time) {
    const pal = world.track.def.palette;
    const player = world.player;
    const baseSeg = segmentAt(world.track, player.z);
    const basePct = (wrapZ(world.track, player.z) % SEG_LEN) / SEG_LEN;
    const playerSeg = segmentAt(world.track, player.z + PLAYER_Z);
    const playerPct = ((wrapZ(world.track, player.z + PLAYER_Z)) % SEG_LEN) / SEG_LEN;
    const playerY = playerSeg.p1.world.y + (playerSeg.p2.world.y - playerSeg.p1.world.y) * playerPct;
    const maxY = H;
    let x = 0, dx = -(baseSeg.curve * basePct);
    drawSky(pal, baseSeg.curve, time);

    const segs = world.track.segments, N = segs.length;
    for (let n = 0; n < DRAW_DIST; n++) {
      const seg = segs[(baseSeg.index + n) % N];
      seg.looped = seg.index < baseSeg.index;
      seg.fog = Math.pow(n / DRAW_DIST, 2) * 0.72;
      seg.clip = maxY;
      const camZ = wrapZ(world.track, player.z) - (seg.looped ? world.track.trackLength : 0);
      project(seg.p1, player.x * ROAD_W - x, playerY + CAM_H, camZ);
      project(seg.p2, player.x * ROAD_W - x - dx, playerY + CAM_H, camZ);
      x += dx; dx += seg.curve;
      seg.p1.world.x = 0; seg.p2.world.x = 0;
      if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;
      const alt = Math.floor(seg.index / RUMBLE) % 2 === 0;
      const isStart = seg.index < 3;
      // ground: sand shoulder band over grass, sea already behind
      ctx.fillStyle = alt ? pal.grass : pal.grassAlt;
      ctx.fillRect(0, seg.p2.screen.y, W, seg.p1.screen.y - seg.p2.screen.y);
      const r1 = seg.p1.screen.w * 1.22, r2 = seg.p2.screen.w * 1.22;
      poly(ctx, seg.p1.screen.x - r1, seg.p1.screen.y, seg.p1.screen.x + r1, seg.p1.screen.y,
        seg.p2.screen.x + r2, seg.p2.screen.y, seg.p2.screen.x - r2, seg.p2.screen.y, pal.sand);
      const k1 = seg.p1.screen.w * 1.09, k2 = seg.p2.screen.w * 1.09;
      poly(ctx, seg.p1.screen.x - k1, seg.p1.screen.y, seg.p1.screen.x + k1, seg.p1.screen.y,
        seg.p2.screen.x + k2, seg.p2.screen.y, seg.p2.screen.x - k2, seg.p2.screen.y, alt ? pal.kerbA : pal.kerbB);
      poly(ctx, seg.p1.screen.x - seg.p1.screen.w, seg.p1.screen.y, seg.p1.screen.x + seg.p1.screen.w, seg.p1.screen.y,
        seg.p2.screen.x + seg.p2.screen.w, seg.p2.screen.y, seg.p2.screen.x - seg.p2.screen.w, seg.p2.screen.y,
        isStart ? '#3a3548' : (alt ? pal.road : pal.roadAlt));
      if (isStart && seg.index === 1) {
        // chequered start line
        const cellW = (seg.p1.screen.w * 2) / 12;
        for (let i = 0; i < 12; i++) {
          ctx.fillStyle = i % 2 ? '#26213a' : '#fff6ea';
          poly(ctx, seg.p1.screen.x - seg.p1.screen.w + i * cellW, seg.p1.screen.y,
            seg.p1.screen.x - seg.p1.screen.w + (i + 1) * cellW, seg.p1.screen.y,
            seg.p2.screen.x - seg.p2.screen.w + (i + 1) * ((seg.p2.screen.w * 2) / 12), seg.p2.screen.y,
            seg.p2.screen.x - seg.p2.screen.w + i * ((seg.p2.screen.w * 2) / 12), seg.p2.screen.y, ctx.fillStyle);
        }
      } else if (alt) {
        for (const laneX of [-0.34, 0.34]) {
          const lw1 = Math.max(1, seg.p1.screen.w * 0.018), lw2 = Math.max(1, seg.p2.screen.w * 0.018);
          poly(ctx, seg.p1.screen.x + laneX * seg.p1.screen.w - lw1, seg.p1.screen.y,
            seg.p1.screen.x + laneX * seg.p1.screen.w + lw1, seg.p1.screen.y,
            seg.p2.screen.x + laneX * seg.p2.screen.w + lw2, seg.p2.screen.y,
            seg.p2.screen.x + laneX * seg.p2.screen.w - lw2, seg.p2.screen.y, pal.lane);
        }
      }
      if (seg.fog > 0.02) {
        ctx.fillStyle = `rgba(255,158,87,${seg.fog * 0.55})`;
        ctx.fillRect(0, seg.p2.screen.y, W, seg.p1.screen.y - seg.p2.screen.y);
      }
    }

    // Entities far-to-near: sprites, item boxes, hazards, projectiles, AI karts.
    const spriteScale = (seg) => seg.p1.screen.scale;
    for (let n = DRAW_DIST - 1; n > 0; n--) {
      const seg = segs[(baseSeg.index + n) % N];
      if (!seg.p1.screen || seg.p1.camera.z <= CAM_DEPTH) continue;
      const scale = spriteScale(seg);
      const destY = seg.p1.screen.y;
      for (const spr of seg.sprites) {
        if (spr.kind === 'gantry') {
          if (seg.p1.screen.w > 12 && seg.p1.screen.w < W * 0.44) drawSprite('gantry', seg.p1.screen.x, destY, seg.p1.screen.w, pal, time);
          continue;
        }
        const destX = seg.p1.screen.x + scale * spr.offset * ROAD_W * (W / 2);
        const size = Math.min(scale * 3400 * (W / 2) * spr.scale * 0.32, H * (spr.scale > 2 ? 0.62 : 0.46));
        if (destX > -size * 2 && destX < W + size * 2) drawSprite(spr.kind, destX, destY, size, pal, time);
      }
      if (seg.itemRow) {
        for (let i = 0; i < seg.itemRow.boxes.length; i++) {
          const box = seg.itemRow.boxes[i];
          if (box.taken > 0) continue;
          const destX = seg.p1.screen.x + scale * box.x * ROAD_W * (W / 2);
          const size = Math.min(scale * 1500 * (W / 2) * 0.34, H * 0.15);
          if (size > 4 && n >= 3) drawItemBox(destX, destY - size * 0.75, size, time, seg.index + i * 1.7);
        }
      }
      // hazards + projectiles living on this segment
      for (const h of world.hazards) {
        if (segmentAt(world.track, h.z).index !== seg.index) continue;
        const destX = seg.p1.screen.x + scale * h.x * ROAD_W * (W / 2);
        const size = Math.min(scale * 1100 * (W / 2) * 0.3, H * 0.16);
        if (size > 3) drawItemIcon('peel', destX, destY - size * 0.25, size);
      }
      for (const pr of world.projectiles) {
        if (segmentAt(world.track, pr.z).index !== seg.index) continue;
        const destX = seg.p1.screen.x + scale * pr.x * ROAD_W * (W / 2);
        const size = Math.min(scale * 1200 * (W / 2) * 0.34, H * 0.14);
        if (size > 3) { ctx.save(); ctx.translate(destX, destY - size * 0.8); ctx.rotate(time * 10); ctx.translate(-destX, -(destY - size * 0.8)); drawItemIcon('coconut', destX, destY - size * 0.8, size); ctx.restore(); }
      }
      for (const kart of world.karts) {
        if (kart.isPlayer) continue;
        const kSeg = segmentAt(world.track, kart.z);
        if (kSeg.index !== seg.index) continue;
        const pct = (wrapZ(world.track, kart.z) % SEG_LEN) / SEG_LEN;
        const kScale = seg.p1.screen.scale + (seg.p2.screen.scale - seg.p1.screen.scale) * pct;
        const destX = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * pct + kScale * kart.x * ROAD_W * (W / 2);
        const destYK = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * pct;
        const size = Math.min(kScale * 1750 * (W / 2) * 0.3, H * 0.4);
        if (size > 5 && destX > -size && destX < W + size) drawKart(kart, destX, destYK, size, time);
      }
      // particles on this segment (drift smoke / flames / stars)
      for (const p of world.particles) {
        if (segmentAt(world.track, p.z).index !== seg.index) continue;
        const destX = seg.p1.screen.x + scale * p.x * ROAD_W * (W / 2);
        const size = Math.max(2, scale * 900 * (W / 2) * 0.3);
        ctx.globalAlpha = clamp(p.t * 1.6, 0, 0.75);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(destX, destY - p.y * size * 1.6, size * (p.kind === 'smoke' ? 0.75 : 0.42), 0, 6.29); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    // Player kart, big and focal, lower centre.
    const bounce = Math.abs(player.x) > 1 && player.speed > MAX_SPEED * 0.4 ? Math.sin(time * 46) * H * 0.004 : 0;
    const playerSize = H * 0.34;
    const playerX = W / 2 - (player.steerVis * W * 0.012);
    drawKart(player, playerX, H * 0.965 + bounce, playerSize, time);
    // speed streaks while boosting
    if (player.boostT > 0) {
      ctx.strokeStyle = 'rgba(255,240,210,0.5)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      for (let i = 0; i < 10; i++) {
        const sx = (i * 197 + time * 900) % W, sy = (i * 131) % H;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (sx < W / 2 ? -46 : 46), sy + 12); ctx.stroke();
      }
    }
    // warm vignette
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(60,20,60,0)'); vg.addColorStop(1, 'rgba(60,20,60,0.34)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  // ---- HUD: icons + numbers only --------------------------------------------
  function pill(x, y, w, h) {
    ctx.fillStyle = 'rgba(38,26,58,0.62)';
    rr(ctx, x, y, w, h, h / 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,180,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  function drawHUD(world, ui) {
    const p = world.player;
    const u = H / 720;
    ctx.textBaseline = 'middle';
    // position (top-left, big)
    pill(18 * u, 16 * u, 132 * u, 58 * u);
    ctx.fillStyle = '#ffd23c'; ctx.textAlign = 'left';
    ctx.font = `900 ${40 * u}px system-ui, sans-serif`;
    ctx.fillText(ordinal(p.position), 34 * u, 46 * u);
    ctx.fillStyle = 'rgba(255,243,224,0.85)';
    ctx.font = `700 ${19 * u}px system-ui, sans-serif`;
    ctx.fillText('/ 8', 102 * u, 52 * u);
    // lap (under position)
    pill(18 * u, 84 * u, 132 * u, 40 * u);
    ctx.fillStyle = '#fff3e0'; ctx.font = `800 ${21 * u}px system-ui, sans-serif`;
    ctx.fillText(`LAP ${Math.min(p.lap, LAPS)}/${LAPS}`, 34 * u, 105 * u);
    // timer (top centre)
    pill(W / 2 - 74 * u, 16 * u, 148 * u, 44 * u);
    ctx.fillStyle = '#fff3e0'; ctx.textAlign = 'center';
    ctx.font = `800 ${25 * u}px system-ui, sans-serif`;
    ctx.fillText(formatTime(world.time), W / 2, 39 * u);
    // item slot (top-right)
    const slot = 76 * u, sx = W - slot - 18 * u, sy = 16 * u;
    ctx.fillStyle = 'rgba(38,26,58,0.62)';
    rr(ctx, sx, sy, slot, slot, 16 * u); ctx.fill();
    ctx.strokeStyle = p.item ? '#ffd23c' : 'rgba(255,220,180,0.35)';
    ctx.lineWidth = p.item ? 3 : 1.5; ctx.stroke();
    if (p.item) drawItemIcon(p.item, sx + slot / 2, sy + slot / 2, slot * 0.72);
    else {
      ctx.fillStyle = 'rgba(255,243,224,0.4)';
      ctx.font = `900 ${34 * u}px system-ui, sans-serif`;
      ctx.fillText('?', sx + slot / 2, sy + slot / 2 + 2 * u);
    }
    // speedometer (bottom-right arc + number)
    const cx = W - 108 * u, cy = H - 92 * u, rad = 74 * u;
    const kmh = Math.round((p.speed / MAX_SPEED) * 148);
    ctx.fillStyle = 'rgba(38,26,58,0.55)';
    ctx.beginPath(); ctx.arc(cx, cy, rad + 14 * u, 0, 6.29); ctx.fill();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,243,224,0.25)'; ctx.lineWidth = 10 * u;
    ctx.beginPath(); ctx.arc(cx, cy, rad, Math.PI * 0.75, Math.PI * 2.25); ctx.stroke();
    const frac = clamp(p.speed / (MAX_SPEED * 1.32), 0, 1);
    ctx.strokeStyle = p.boostT > 0 ? '#ff8a3c' : '#ffd23c';
    ctx.beginPath(); ctx.arc(cx, cy, rad, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * frac)); ctx.stroke();
    ctx.fillStyle = '#fff6ea'; ctx.textAlign = 'center';
    ctx.font = `900 ${44 * u}px system-ui, sans-serif`;
    ctx.fillText(String(kmh), cx, cy - 6 * u);
    ctx.font = `700 ${16 * u}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,243,224,0.8)';
    ctx.fillText('km/h', cx, cy + 26 * u);
    // drift charge bar (only while drifting/charged)
    if (p.drifting || p.driftCharge > 0) {
      const bw = 190 * u;
      pill(W / 2 - bw / 2, H - 44 * u, bw, 20 * u);
      ctx.fillStyle = p.driftCharge > 0.9 ? '#ffb020' : '#7ee8fa';
      rr(ctx, W / 2 - bw / 2 + 4 * u, H - 40 * u, (bw - 8 * u) * clamp(p.driftCharge / 1.2, 0, 1), 12 * u, 6 * u); ctx.fill();
    }
    drawMinimap(world, u);
    // centre banner (GO / LAP 2 / FINAL LAP) — one short label
    if (world.bannerT > 0 && world.banner) {
      const scale = 1 + Math.max(0, world.bannerT - 1.9) * 0.5;
      ctx.save(); ctx.translate(W / 2, H * 0.3); ctx.scale(scale, scale);
      ctx.font = `900 ${64 * u}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 10 * u; ctx.strokeStyle = 'rgba(38,26,58,0.85)';
      ctx.strokeText(world.banner, 0, 0);
      ctx.fillStyle = '#ffd23c'; ctx.fillText(world.banner, 0, 0);
      ctx.restore();
    }
    if (ui.muted) {
      ctx.fillStyle = 'rgba(255,243,224,0.75)';
      ctx.font = `700 ${17 * u}px system-ui, sans-serif`; ctx.textAlign = 'right';
      ctx.fillText('MUTE', W - 22 * u, 112 * u);
    }
  }

  function drawMinimap(world, u) {
    const size = 148 * u, x0 = 18 * u, y0 = H - size - 18 * u;
    ctx.fillStyle = 'rgba(38,26,58,0.55)';
    rr(ctx, x0 - 8 * u, y0 - 8 * u, size + 16 * u, size + 16 * u, 16 * u); ctx.fill();
    const pts = world.track.outline;
    ctx.strokeStyle = 'rgba(255,243,224,0.9)'; ctx.lineWidth = 5 * u; ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const px = x0 + pt.x * size, py = y0 + pt.y * size;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.closePath(); ctx.stroke();
    const at = (kart) => {
      const frac = wrapZ(world.track, kart.z) / world.track.trackLength;
      const idx = Math.floor(frac * pts.length) % pts.length;
      return pts[idx];
    };
    for (const kart of world.karts) {
      if (kart.isPlayer) continue;
      const pt = at(kart);
      ctx.fillStyle = KARTS[kart.i].body;
      ctx.beginPath(); ctx.arc(x0 + pt.x * size, y0 + pt.y * size, 4.5 * u, 0, 6.29); ctx.fill();
    }
    const pp = at(world.player);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x0 + pp.x * size, y0 + pp.y * size, 7 * u, 0, 6.29); ctx.fill();
    ctx.fillStyle = KARTS[0].body;
    ctx.beginPath(); ctx.arc(x0 + pp.x * size, y0 + pp.y * size, 4.6 * u, 0, 6.29); ctx.fill();
  }

  function drawCountdown(world) {
    const u = H / 720;
    const shown = Math.ceil(world.countT - 0.6);
    const lit = shown >= 3 ? 1 : shown === 2 ? 2 : 3;
    const cx = W / 2, cy = H * 0.37, r = 30 * u, gap = 78 * u;
    ctx.fillStyle = 'rgba(38,26,58,0.78)';
    rr(ctx, cx - gap - r - 18 * u, cy - r - 16 * u, (gap + r + 18 * u) * 2, (r + 16 * u) * 2, 22 * u); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const on = world.state === 'race' || i < lit;
      ctx.fillStyle = world.state === 'race' ? '#51d88a' : on ? '#e63b2e' : 'rgba(255,243,224,0.22)';
      ctx.beginPath(); ctx.arc(cx + (i - 1) * gap, cy, r, 0, 6.29); ctx.fill();
      if (on) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath(); ctx.arc(cx + (i - 1) * gap - r * 0.32, cy - r * 0.34, r * 0.3, 0, 6.29); ctx.fill();
      }
    }
  }

  // ---- screens ---------------------------------------------------------------
  function drawTitle(world, ui, time) {
    drawWorld(world, time);
    const u = H / 720;
    ctx.fillStyle = 'rgba(38,20,58,0.34)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${86 * u}px system-ui, sans-serif`;
    ctx.lineWidth = 14 * u; ctx.strokeStyle = 'rgba(38,26,58,0.9)';
    ctx.strokeText('SUNSET KART GP', W / 2, H * 0.17);
    const tg = ctx.createLinearGradient(0, H * 0.1, 0, H * 0.24);
    tg.addColorStop(0, '#fff3b0'); tg.addColorStop(0.55, '#ffb020'); tg.addColorStop(1, '#ff5a3c');
    ctx.fillStyle = tg; ctx.fillText('SUNSET KART GP', W / 2, H * 0.17);
    ctx.font = `700 ${22 * u}px system-ui, sans-serif`;
    ctx.fillStyle = '#fff3e0';
    ctx.fillText('3 tracks · 8 karts · 3 laps · drift to boost', W / 2, H * 0.255);
    // track cards
    const cardW = Math.min(300 * u, W * 0.28), cardH = 118 * u, gap = 22 * u;
    const totalW = cardW * 3 + gap * 2, x0 = W / 2 - totalW / 2, y0 = H * 0.34;
    TRACKS.forEach((t, i) => {
      const x = x0 + i * (cardW + gap), sel = i === ui.trackIdx;
      ctx.fillStyle = sel ? 'rgba(255,210,60,0.94)' : 'rgba(38,26,58,0.72)';
      rr(ctx, x, y0, cardW, cardH, 18 * u); ctx.fill();
      if (sel) { ctx.strokeStyle = '#fff6ea'; ctx.lineWidth = 3.5 * u; ctx.stroke(); }
      const pal = t.palette;
      const g = ctx.createLinearGradient(x, y0, x, y0 + cardH * 0.52);
      g.addColorStop(0, pal.skyMid); g.addColorStop(1, pal.skyLow);
      ctx.fillStyle = g; rr(ctx, x + 10 * u, y0 + 10 * u, cardW - 20 * u, cardH * 0.44, 12 * u); ctx.fill();
      ctx.fillStyle = pal.sun;
      ctx.beginPath(); ctx.arc(x + cardW * 0.72, y0 + cardH * 0.3, 17 * u, 0, 6.29); ctx.fill();
      drawPalm(x + cardW * 0.24, y0 + cardH * 0.54, 34 * u, 0.5);
      ctx.fillStyle = sel ? '#3a2410' : '#fff3e0';
      ctx.font = `900 ${23 * u}px system-ui, sans-serif`;
      ctx.fillText(t.name, x + cardW / 2, y0 + cardH * 0.72);
      ctx.font = `600 ${15.5 * u}px system-ui, sans-serif`;
      ctx.fillStyle = sel ? 'rgba(58,36,16,0.8)' : 'rgba(255,243,224,0.75)';
      ctx.fillText(t.tag, x + cardW / 2, y0 + cardH * 0.88);
    });
    // difficulty pills
    const dy = y0 + cardH + 44 * u;
    DIFFICULTIES.forEach((d, i) => {
      const w = 168 * u, x = W / 2 + (i - 1) * (w + 18 * u) - w / 2, sel = i === ui.diffIdx;
      ctx.fillStyle = sel ? '#ff5a3c' : 'rgba(38,26,58,0.72)';
      rr(ctx, x, dy - 24 * u, w, 48 * u, 24 * u); ctx.fill();
      if (sel) { ctx.strokeStyle = '#fff6ea'; ctx.lineWidth = 3 * u; ctx.stroke(); }
      ctx.fillStyle = '#fff6ea'; ctx.font = `900 ${22 * u}px system-ui, sans-serif`;
      ctx.fillText(d.name.toUpperCase(), x + w / 2, dy + 1 * u);
    });
    const pulse = 1 + Math.sin(time * 4) * 0.03;
    ctx.save(); ctx.translate(W / 2, dy + 74 * u); ctx.scale(pulse, pulse);
    ctx.font = `900 ${34 * u}px system-ui, sans-serif`;
    ctx.lineWidth = 8 * u; ctx.strokeStyle = 'rgba(38,26,58,0.9)';
    ctx.strokeText('PRESS ENTER TO RACE', 0, 0);
    ctx.fillStyle = '#ffd23c'; ctx.fillText('PRESS ENTER TO RACE', 0, 0);
    ctx.restore();
    ctx.font = `600 ${18 * u}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,243,224,0.92)';
    ctx.fillText('Arrows / WASD drive · Shift drift · Space item · P pause', W / 2, dy + 118 * u);
    if (ui.best > 0) {
      ctx.fillText(`Best finish ${formatTime(ui.best)}`, W / 2, dy + 148 * u);
    }
  }

  function drawResults(world, ui, time) {
    drawWorld(world, time);
    const u = H / 720;
    ctx.fillStyle = 'rgba(38,20,58,0.46)'; ctx.fillRect(0, 0, W, H);
    const rows = world.results();
    const me = rows.find((r) => r.isPlayer);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${68 * u}px system-ui, sans-serif`;
    ctx.lineWidth = 12 * u; ctx.strokeStyle = 'rgba(38,26,58,0.9)';
    const headline = me.position === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(me.position).toUpperCase()}`;
    ctx.strokeText(headline, W / 2, H * 0.14);
    ctx.fillStyle = '#ffd23c'; ctx.fillText(headline, W / 2, H * 0.14);
    // podium: top 3 karts on blocks
    const podiumY = H * 0.52, heights = [118, 84, 62], order = [1, 0, 2];
    order.forEach((rank, slot) => {
      const row = rows[rank]; if (!row) return;
      const kart = world.karts.find((k) => k.name === row.name);
      const bx = W / 2 + (slot - 1) * 190 * u, bh = heights[rank] * u;
      ctx.fillStyle = ['#ffd23c', '#d9dee8', '#e8a06a'][rank];
      rr(ctx, bx - 78 * u, podiumY - bh, 156 * u, bh, 10 * u); ctx.fill();
      ctx.fillStyle = '#3a2410'; ctx.font = `900 ${40 * u}px system-ui, sans-serif`;
      ctx.fillText(String(rank + 1), bx, podiumY - bh / 2);
      drawKart(kart, bx, podiumY - bh - 6 * u, 128 * u, time);
      ctx.fillStyle = '#fff6ea'; ctx.font = `800 ${20 * u}px system-ui, sans-serif`;
      ctx.fillText(row.name, bx, podiumY + 24 * u);
    });
    // full standings, two columns of four
    const sy = H * 0.63;
    rows.forEach((row, i) => {
      const col = Math.floor(i / 4), r = i % 4;
      const x = W / 2 + (col === 0 ? -300 * u : 60 * u), y = sy + r * 40 * u;
      const kart = world.karts.find((k) => k.name === row.name);
      ctx.fillStyle = row.isPlayer ? 'rgba(255,210,60,0.92)' : 'rgba(38,26,58,0.68)';
      rr(ctx, x, y - 17 * u, 240 * u, 34 * u, 17 * u); ctx.fill();
      ctx.fillStyle = KARTS[kart.i].body;
      ctx.beginPath(); ctx.arc(x + 24 * u, y, 10 * u, 0, 6.29); ctx.fill();
      ctx.fillStyle = row.isPlayer ? '#3a2410' : '#fff3e0';
      ctx.font = `800 ${19 * u}px system-ui, sans-serif`; ctx.textAlign = 'left';
      ctx.fillText(`${row.position}. ${row.name}`, x + 44 * u, y + 1 * u);
      ctx.textAlign = 'right';
      ctx.fillText(row.time !== null ? formatTime(row.time) : `Lap ${row.lap}`, x + 224 * u, y + 1 * u);
      ctx.textAlign = 'center';
    });
    ctx.font = `800 ${24 * u}px system-ui, sans-serif`;
    ctx.fillStyle = '#ffd23c';
    ctx.fillText('ENTER rematch · R new race · Esc menu', W / 2, H * 0.94);
    void ui;
  }

  function drawPause(world, time) {
    drawWorld(world, time);
    drawHUD(world, { muted: false });
    const u = H / 720;
    ctx.fillStyle = 'rgba(38,20,58,0.52)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${64 * u}px system-ui, sans-serif`;
    ctx.fillStyle = '#ffd23c'; ctx.fillText('PAUSED', W / 2, H * 0.4);
    ctx.font = `700 ${24 * u}px system-ui, sans-serif`;
    ctx.fillStyle = '#fff3e0';
    ctx.fillText('P resume · R restart · Esc menu', W / 2, H * 0.5);
  }

  return {
    draw(world, ui, time) {
      if (ui.screen === 'title') drawTitle(world, ui, time);
      else if (ui.screen === 'results') drawResults(world, ui, time);
      else if (ui.screen === 'pause') drawPause(world, time);
      else {
        drawWorld(world, time);
        drawHUD(world, ui);
        if (world.state === 'countdown') drawCountdown(world);
      }
    },
    // Exposed for the title-screen card hit areas in main.js.
    cardRects() {
      const u = H / 720;
      const cardW = Math.min(300 * u, W * 0.28), cardH = 118 * u, gap = 22 * u;
      const totalW = cardW * 3 + gap * 2, x0 = W / 2 - totalW / 2, y0 = H * 0.34;
      const tracks = TRACKS.map((_, i) => ({ x: x0 + i * (cardW + gap), y: y0, w: cardW, h: cardH }));
      const dy = y0 + cardH + 44 * u;
      const diffs = DIFFICULTIES.map((_, i) => {
        const w = 168 * u;
        return { x: W / 2 + (i - 1) * (w + 18 * u) - w / 2, y: dy - 24 * u, w, h: 48 * u };
      });
      return { tracks, diffs };
    },
  };
}
export { ITEMS };
