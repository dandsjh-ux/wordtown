// Word Chase - graphics quality levels and automatic adjustment
//
// "Auto" starts from a sensible level for the device, then watches the real frame time and steps
// down (resolution first, decoration second) until the game runs smoothly.
export const LEVELS = {
  low: { pixels: 0.85, shadow: 1024, shadowEvery: 2, bump: 0, fur: 0.35, leaves: false, grass: 0, samples: 0, blur: false, env: 0 },
  medium: { pixels: 1.25, shadow: 1024, bump: 1, fur: 0.65, leaves: true, grass: 0.4, samples: 2, blur: false, env: 0.45 },
  high: { pixels: 1.75, shadow: 2048, bump: 1, fur: 1, leaves: true, grass: 1, samples: 4, blur: true, env: 0.45 },
};
const ORDER = ['low', 'medium', 'high'];

export class Quality {
  constructor(touch, apply) {
    this.apply = apply;
    this.start = touch ? 'medium' : 'high';
    this.mode = 'auto';
    try { const v = localStorage.getItem('wc-quality'); if (v === 'auto' || LEVELS[v]) this.mode = v; } catch { /* ignore */ }
    this.level = this.mode === 'auto' ? this.start : this.mode;
    this.scale = 1;
    this.reset();
  }

  reset() { this.slow = 0; this.frames = 0; this.time = 0; }

  current() { return { ...LEVELS[this.level], name: this.level, scale: this.scale }; }

  cycle() {
    const modes = ['auto', 'high', 'medium', 'low'];
    this.mode = modes[(modes.indexOf(this.mode) + 1) % modes.length];
    this.level = this.mode === 'auto' ? this.start : this.mode;
    this.scale = 1;
    this.reset();
    try { localStorage.setItem('wc-quality', this.mode); } catch { /* ignore */ }
    this.apply(this.current());
    return this.mode;
  }

  // Call once per frame with the real time since the last frame (seconds)
  frame(dt) {
    if (this.mode !== 'auto' || dt > 1 || document.hidden) return;
    this.time += dt; this.frames++;
    if (this.time < 1.5 || this.frames < 5) return;
    const avg = this.time / this.frames;
    this.time = 0; this.frames = 0;
    this.slow = avg > 1 / 42 ? this.slow + 1 : 0;
    if (this.slow < 2) return; // one slow spell can be a loading hiccup, two in a row is the device
    this.slow = 0;
    const i = ORDER.indexOf(this.level);
    if (this.scale > 0.8 && this.level !== 'low') this.scale = 0.75;
    else if (i > 0) { this.level = ORDER[i - 1]; this.scale = 1; } else if (this.scale > 0.6) this.scale -= 0.2;
    else return;
    this.apply(this.current());
  }
}
