// Word Chase - keyboard, mouse and touch input + camera controls
// Uses physical key codes (e.code) so WASD works on any keyboard layout.

export const KEYS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  dash: ['ShiftLeft', 'ShiftRight', 'Space'],
  blink: ['KeyF', 'Enter'],
  rotLeft: ['KeyQ'],
  rotRight: ['KeyE'],
  zoomIn: ['KeyZ', 'Equal', 'NumpadAdd'],
  zoomOut: ['KeyX', 'Minus', 'NumpadSubtract'],
  tiltUp: ['KeyT', 'PageUp'],
  tiltDown: ['KeyG', 'PageDown'],
  view: ['KeyC'],
  reset: ['KeyV'],
};

export const CAMERA_VIEWS = [
  { name: 'Close-up', zoom: 10, pitch: 0.42 },
  { name: 'Normal', zoom: 17, pitch: 0.72 },
  { name: 'Far', zoom: 26, pitch: 0.88 },
  { name: 'Top-down', zoom: 30, pitch: 1.42 },
];

const ZOOM_MIN = 7, ZOOM_MAX = 36, PITCH_MIN = 0.2, PITCH_MAX = 1.48;
const BLOCKED_DEFAULTS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Enter']);
const has = (set, action) => KEYS[action].some((c) => set.has(c));

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.camYaw = 0;            // camera yaw (radians)
    this.camPitch = 0.72;       // camera pitch (radians above horizontal)
    this.zoom = 17;
    this.viewIndex = 1;
    this.stick = { x: 0, y: 0, active: false };
    this.onDash = null;
    this.onBlink = null;
    this.onResetCamera = null;
    this.onViewChange = null;
    this.enabled = false;
    this.isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.loadPrefs();

    addEventListener('keydown', (e) => {
      if (!this.enabled || isTyping(e)) return;
      if (BLOCKED_DEFAULTS.has(e.code)) e.preventDefault();
      // never let a focused HUD button swallow Space / Enter
      if (document.activeElement && document.activeElement !== document.body && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (KEYS.dash.includes(e.code)) this.onDash && this.onDash();
      if (KEYS.blink.includes(e.code)) this.onBlink && this.onBlink();
      if (KEYS.view.includes(e.code)) this.cycleView();
      if (KEYS.reset.includes(e.code)) this.onResetCamera && this.onResetCamera();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.keys.clear(); });

    // mouse: left OR right drag orbits the camera, wheel zooms
    let dragging = false, lx = 0, ly = 0;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || !this.enabled) return;
      dragging = true; lx = e.clientX; ly = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      this.rotate(-(e.clientX - lx) * 0.006);
      this.tilt((e.clientY - ly) * 0.004);
      lx = e.clientX; ly = e.clientY;
    });
    const endDrag = () => { dragging = false; canvas.style.cursor = ''; this.savePrefs(); };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.zoomBy(e.deltaY * 0.012);
    }, { passive: false });

    // touch: drag on the right part of the screen to orbit; pinch to zoom
    const touches = new Map();
    let pinchDist = 0;
    canvas.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        if (t.clientX > innerWidth * 0.35) touches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
      if (touches.size === 2) { const [a, b] = [...touches.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        const prev = touches.get(t.identifier);
        if (!prev) continue;
        if (touches.size === 1) {
          this.rotate(-(t.clientX - prev.x) * 0.008);
          this.tilt((t.clientY - prev.y) * 0.005);
        }
        prev.x = t.clientX; prev.y = t.clientY;
      }
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist) this.zoomBy((pinchDist - d) * 0.05);
        pinchDist = d;
      }
    }, { passive: true });
    const endTouch = (e) => {
      for (const t of e.changedTouches) touches.delete(t.identifier);
      if (touches.size < 2) pinchDist = 0;
      this.savePrefs();
    };
    canvas.addEventListener('touchend', endTouch);
    canvas.addEventListener('touchcancel', endTouch);
  }

  // ---- camera helpers ----
  rotate(d) { this.camYaw += d; }
  tilt(d) { this.camPitch = clamp(this.camPitch + d, PITCH_MIN, PITCH_MAX); }
  zoomBy(d) { this.zoom = clamp(this.zoom + d, ZOOM_MIN, ZOOM_MAX); }
  cycleView() {
    this.viewIndex = (this.viewIndex + 1) % CAMERA_VIEWS.length;
    const v = CAMERA_VIEWS[this.viewIndex];
    this.zoom = v.zoom;
    this.camPitch = v.pitch;
    this.savePrefs();
    this.onViewChange && this.onViewChange(v);
  }
  loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem('wc-camera') || 'null');
      if (p) { this.zoom = clamp(+p.zoom || 17, ZOOM_MIN, ZOOM_MAX); this.camPitch = clamp(+p.pitch || 0.72, PITCH_MIN, PITCH_MAX); this.viewIndex = p.view | 0; }
    } catch { /* ignore */ }
  }
  savePrefs() {
    try { localStorage.setItem('wc-camera', JSON.stringify({ zoom: this.zoom, pitch: this.camPitch, view: this.viewIndex })); } catch { /* ignore */ }
  }

  // Bind the on-screen camera buttons (work with mouse and touch). Holding a button repeats.
  bindCameraButtons(map) {
    for (const [sel, fn] of Object.entries(map)) {
      const el = document.querySelector(sel);
      if (!el) continue;
      let timer = null;
      const stop = () => { clearInterval(timer); timer = null; this.savePrefs(); };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        fn();
        if (el.dataset.repeat) timer = setInterval(fn, 40);
      });
      el.addEventListener('pointerup', stop);
      el.addEventListener('pointerleave', stop);
      el.addEventListener('pointercancel', stop);
      el.addEventListener('click', (e) => { e.preventDefault(); el.blur(); });
    }
  }

  bindTouchControls(stickEl, dashBtn, blinkBtn) {
    const knob = stickEl.querySelector('.knob');
    let id = null;
    const R = 50;
    const update = (cx, cy) => {
      const rect = stickEl.getBoundingClientRect();
      let dx = cx - (rect.left + rect.width / 2);
      let dy = cy - (rect.top + rect.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.stick.x = dx / R;
      this.stick.y = dy / R;
    };
    stickEl.addEventListener('pointerdown', (e) => {
      id = e.pointerId; stickEl.setPointerCapture(id);
      this.stick.active = true; update(e.clientX, e.clientY);
    });
    stickEl.addEventListener('pointermove', (e) => { if (e.pointerId === id) update(e.clientX, e.clientY); });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null; this.stick.active = false; this.stick.x = 0; this.stick.y = 0;
      knob.style.transform = '';
    };
    stickEl.addEventListener('pointerup', end);
    stickEl.addEventListener('pointercancel', end);
    dashBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onDash && this.onDash(); });
    blinkBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.onBlink && this.onBlink(); });
  }

  // Continuous camera keys (call once per frame)
  update(dt) {
    if (!this.enabled) return;
    const k = this.keys;
    if (has(k, 'rotLeft')) this.rotate(dt * 2.2);
    if (has(k, 'rotRight')) this.rotate(-dt * 2.2);
    if (has(k, 'zoomIn')) this.zoomBy(-dt * 18);
    if (has(k, 'zoomOut')) this.zoomBy(dt * 18);
    if (has(k, 'tiltUp')) this.tilt(dt * 1.2);
    if (has(k, 'tiltDown')) this.tilt(-dt * 1.2);
  }

  // Movement vector in world space (relative to the camera yaw), length 0..1
  moveVector() {
    let fx = 0, fz = 0;
    const k = this.keys;
    if (this.enabled) {
      if (has(k, 'forward')) fz -= 1;
      if (has(k, 'back')) fz += 1;
      if (has(k, 'left')) fx -= 1;
      if (has(k, 'right')) fx += 1;
    }
    if (this.stick.active) { fx += this.stick.x; fz += this.stick.y; }
    const len = Math.hypot(fx, fz);
    if (len < 0.08) return { x: 0, z: 0, mag: 0 };
    const nx = fx / len, nz = fz / len;
    const mag = Math.min(1, len);
    const c = Math.cos(this.camYaw), s = Math.sin(this.camYaw);
    // rotate the (screen-space) input by the camera yaw
    return { x: nx * c + nz * s, z: -nx * s + nz * c, mag };
  }
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
}
