// Word Chase - tiny synthesized sound effects (no audio files needed)
let ctx = null;
let master = null;
let muted = false;
try { muted = localStorage.getItem('wc-muted') === '1'; } catch { /* ignore */ }

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, { type = 'sine', vol = 0.5, slide = 0, delay = 0 } = {}) {
  if (muted) return;
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

export const sfx = {
  unlock() { ensure(); },
  isMuted() { return muted; },
  toggleMute() {
    muted = !muted;
    try { localStorage.setItem('wc-muted', muted ? '1' : '0'); } catch { /* ignore */ }
    return muted;
  },
  correct() { tone(660, 0.12, { type: 'triangle' }); tone(880, 0.12, { type: 'triangle', delay: 0.08 }); tone(1320, 0.18, { type: 'triangle', delay: 0.16, vol: 0.4 }); },
  wrong() { tone(220, 0.25, { type: 'square', vol: 0.18, slide: -90 }); tone(180, 0.3, { type: 'square', vol: 0.15, delay: 0.12, slide: -80 }); },
  powerup() { for (let i = 0; i < 5; i++) tone(500 + i * 180, 0.1, { type: 'sine', delay: i * 0.05, vol: 0.35 }); },
  dash() { tone(300, 0.18, { type: 'sawtooth', vol: 0.12, slide: 500 }); },
  blink() { tone(1200, 0.25, { type: 'sine', vol: 0.3, slide: -900 }); tone(400, 0.25, { type: 'sine', vol: 0.25, slide: 900, delay: 0.05 }); },
  tagged() { tone(500, 0.12, { type: 'square', vol: 0.2, slide: 400 }); tone(300, 0.35, { type: 'triangle', vol: 0.4, slide: -220, delay: 0.1 }); },
  tag() { tone(400, 0.1, { type: 'triangle' }); tone(800, 0.2, { type: 'triangle', delay: 0.08 }); },
  shield() { tone(900, 0.2, { type: 'sine', vol: 0.3 }); tone(600, 0.3, { type: 'sine', vol: 0.3, delay: 0.1 }); },
  pulse() { tone(140, 0.6, { type: 'sine', vol: 0.5, slide: 300 }); tone(880, 0.15, { type: 'sine', vol: 0.2, delay: 0.3 }); },
  tick() { tone(1000, 0.06, { type: 'square', vol: 0.12 }); },
  go() { tone(523, 0.12, { type: 'triangle' }); tone(659, 0.12, { type: 'triangle', delay: 0.1 }); tone(784, 0.3, { type: 'triangle', delay: 0.2 }); },
  roundEnd() { [784, 659, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.16, { type: 'triangle', delay: i * 0.11, vol: 0.35 })); },
};
