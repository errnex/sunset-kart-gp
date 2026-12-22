// All sound is synthesized with WebAudio oscillators — no audio files.
// Engine hum tracks speed; short jingles for countdown, pickup, boost, hits;
// a light marimba-ish bass loop while racing. M toggles mute.
export function createAudio() {
  let ctx = null, master = null, engine = null, engineGain = null;
  let muted = false, musicTimer = 0, beat = 0;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return false; }
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    engine = ctx.createOscillator(); engine.type = 'sawtooth'; engine.frequency.value = 60;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 520;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    engine.connect(filter); filter.connect(engineGain); engineGain.connect(master);
    engine.start();
    return true;
  }
  function tone(freq, dur, type = 'sine', vol = 0.22, slideTo = null, delay = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  const BASS = [130.8, 0, 196, 0, 164.8, 0, 196, 0, 146.8, 0, 220, 0, 196, 0, 164.8, 0];
  const LEAD = [523.3, 0, 659.3, 783.99, 0, 659.3, 0, 587.3, 523.3, 0, 659.3, 880, 0, 783.99, 659.3, 0];

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; if (engineGain) engineGain.gain.value = 0; return muted; },
    get muted() { return muted; },
    update(dt, speedPct, racing) {
      if (!ctx) return;
      if (engineGain) {
        const target = muted || !racing ? 0 : 0.035 + speedPct * 0.05;
        engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
        engine.frequency.setTargetAtTime(55 + speedPct * 165, ctx.currentTime, 0.06);
      }
      if (racing && !muted) {
        musicTimer -= dt;
        if (musicTimer <= 0) {
          musicTimer = 0.21;
          const b = BASS[beat % 16], l = LEAD[beat % 16];
          if (b) tone(b, 0.19, 'triangle', 0.13);
          if (l && beat % 2 === 0) tone(l, 0.16, 'sine', 0.045);
          beat += 1;
        }
      }
    },
    countBeep(final) { tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12); },
    pickup() { tone(784, 0.1, 'sine', 0.2); tone(1046.5, 0.16, 'sine', 0.2, null, 0.08); },
    boost() { tone(300, 0.45, 'sawtooth', 0.1, 980); },
    driftBoost() { tone(420, 0.35, 'triangle', 0.18, 1180); },
    hit() { tone(220, 0.4, 'square', 0.16, 70); },
    bump() { tone(140, 0.12, 'square', 0.12, 90); },
    shieldBlock() { tone(990, 0.25, 'sine', 0.18, 1320); },
    lap() { tone(659.3, 0.12, 'triangle', 0.18); tone(880, 0.2, 'triangle', 0.18, null, 0.1); },
    finish() { [523.3, 659.3, 783.99, 1046.5].forEach((f, i) => tone(f, 0.32, 'triangle', 0.2, null, i * 0.14)); },
  };
}
