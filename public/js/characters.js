// Word Chase - cute low-poly animal characters
import * as THREE from 'three';

const G = {
  body: new THREE.SphereGeometry(0.5, 20, 16),
  head: new THREE.SphereGeometry(0.52, 22, 18),
  eye: new THREE.SphereGeometry(0.085, 10, 8),
  shine: new THREE.SphereGeometry(0.03, 6, 5),
  small: new THREE.SphereGeometry(0.16, 12, 10),
  foot: new THREE.SphereGeometry(0.17, 12, 8),
  arm: new THREE.SphereGeometry(0.14, 10, 8),
  bunnyEar: new THREE.CapsuleGeometry(0.11, 0.48, 4, 10),
  catEar: new THREE.ConeGeometry(0.18, 0.34, 4),
  hat: new THREE.ConeGeometry(0.3, 0.62, 16),
  ring: new THREE.RingGeometry(0.75, 0.95, 32),
  bubble: new THREE.SphereGeometry(1.15, 24, 18),
  beak: new THREE.ConeGeometry(0.1, 0.22, 8),
};

const mats = new Map();
function mat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...opts }));
  return mats.get(key);
}

function mesh(geo, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  return m;
}

export function makeLabel(text, color = '#2d2a4a') {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = '600 44px Fredoka, Nunito, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 60;
  c.width = w; c.height = 72;
  ctx.font = font;
  ctx.fillStyle = 'rgba(255,253,247,0.92)';
  roundRect(ctx, 2, 6, w - 4, 60, 28); ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(30, 36, 11, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2d2a4a';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 48, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  const h = 0.48;
  sp.scale.set((w / 72) * h, h, 1);
  sp.renderOrder = 10;
  return sp;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Character {
  constructor({ color = '#ff6b6b', avatar = 'bear', name = '', showLabel = true } = {}) {
    this.group = new THREE.Group();
    this.rig = new THREE.Group();          // bounces / leans
    this.group.add(this.rig);
    this.phase = Math.random() * 10;
    this.avatar = avatar;
    this.color = color;
    this.build(color, avatar);

    // ground ring (tagger = red, speed = yellow)
    this.ring = new THREE.Mesh(G.ring, new THREE.MeshBasicMaterial({ color: 0xff3b4f, transparent: true, opacity: 0.85, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.04;
    this.ring.visible = false;
    this.group.add(this.ring);

    this.bubble = new THREE.Mesh(G.bubble, new THREE.MeshStandardMaterial({
      color: 0x7fd8ff, transparent: true, opacity: 0.28, roughness: 0.1, emissive: 0x3aa0ff, emissiveIntensity: 0.4, depthWrite: false,
    }));
    this.bubble.position.y = 1.0;
    this.bubble.visible = false;
    this.group.add(this.bubble);

    if (showLabel && name) {
      this.label = makeLabel(name, color);
      this.label.position.y = 2.75;
      this.group.add(this.label);
    }
    this.tagger = false;
    this.flags = 0;
  }

  build(color, avatar) {
    const c = new THREE.Color(color);
    const light = c.clone().lerp(new THREE.Color(0xffffff), 0.55);
    const dark = c.clone().multiplyScalar(0.72);
    const M = mat(c.getHex());
    const ML = mat(light.getHex());
    const MD = mat(dark.getHex());
    const black = mat(0x2a2438, { roughness: 0.3 });
    const white = mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.4 });
    const pink = mat(0xff9fb5);
    const r = this.rig;

    this.body = mesh(G.body, M, 0, 0.72, 0, 1, 0.95, 0.9);
    r.add(this.body);
    r.add(mesh(G.body, ML, 0, 0.66, 0.2, 0.62, 0.62, 0.5));
    this.head = new THREE.Group();
    this.head.position.y = 1.45;
    r.add(this.head);
    const hd = this.head;
    hd.add(mesh(G.head, M, 0, 0, 0, 1, 0.94, 0.95));
    for (const s of [-1, 1]) {
      hd.add(mesh(G.eye, black, s * 0.18, 0.05, 0.44, 1, 1.15, 0.7));
      hd.add(mesh(G.shine, white, s * 0.18 + 0.03, 0.09, 0.505));
      hd.add(mesh(G.small, pink, s * 0.31, -0.1, 0.38, 0.55, 0.32, 0.2));
    }
    if (avatar === 'chick') {
      const beak = mesh(G.beak, mat(0xff9f1c), 0, -0.06, 0.55);
      beak.rotation.x = Math.PI / 2;
      hd.add(beak);
      for (let i = -1; i <= 1; i++) {
        const t = mesh(G.beak, M, i * 0.09, 0.56, 0, 0.8, 1.2, 0.8);
        t.rotation.z = -i * 0.4;
        hd.add(t);
      }
    } else {
      // snout + nose
      hd.add(mesh(G.small, ML, 0, -0.12, 0.44, 0.95, 0.65, 0.55));
      hd.add(mesh(G.eye, black, 0, -0.06, 0.53, 0.8, 0.6, 0.6));
    }
    if (avatar === 'bear') {
      for (const s of [-1, 1]) {
        hd.add(mesh(G.small, M, s * 0.36, 0.4, -0.02, 1.1, 1.1, 0.8));
        hd.add(mesh(G.small, pink, s * 0.36, 0.4, 0.06, 0.6, 0.6, 0.4));
      }
    } else if (avatar === 'bunny') {
      for (const s of [-1, 1]) {
        const ear = new THREE.Group();
        ear.position.set(s * 0.18, 0.42, -0.05);
        ear.rotation.z = -s * 0.18;
        ear.add(mesh(G.bunnyEar, M, 0, 0.3, 0));
        ear.add(mesh(G.bunnyEar, pink, 0, 0.3, 0.06, 0.55, 0.8, 0.4));
        hd.add(ear);
        (this.ears ||= []).push(ear);
      }
    } else if (avatar === 'cat') {
      for (const s of [-1, 1]) {
        const e = mesh(G.catEar, M, s * 0.3, 0.46, 0);
        e.rotation.z = -s * 0.35;
        e.rotation.y = Math.PI / 4;
        hd.add(e);
        const i = mesh(G.catEar, pink, s * 0.29, 0.43, 0.06, 0.55, 0.6, 0.4);
        i.rotation.z = -s * 0.35; i.rotation.y = Math.PI / 4;
        hd.add(i);
      }
    } else if (avatar === 'pup') {
      for (const s of [-1, 1]) {
        const e = mesh(G.small, MD, s * 0.5, 0.0, -0.02, 0.6, 1.5, 0.95);
        e.rotation.z = s * 0.35;
        hd.add(e);
        (this.ears ||= []).push(e);
      }
    }
    // arms & feet
    this.arms = [-1, 1].map((s) => { const a = mesh(G.arm, M, s * 0.5, 0.8, 0.05, 0.9, 1.2, 0.9); r.add(a); return a; });
    if (avatar === 'chick') for (const a of this.arms) a.scale.set(0.5, 1.4, 1.1);
    this.feet = [-1, 1].map((s) => { const f = mesh(G.foot, avatar === 'chick' ? mat(0xff9f1c) : MD, s * 0.2, 0.1, 0.06, 1, 0.6, 1.3); this.group.add(f); return f; });
    // tail
    if (avatar === 'bunny') r.add(mesh(G.small, mat(0xffffff), 0, 0.55, -0.45, 1.1, 1.1, 1.1));
    else if (avatar === 'cat') {
      const tail = mesh(new THREE.CapsuleGeometry(0.07, 0.6, 4, 8), M, 0, 0.8, -0.5);
      tail.rotation.x = -0.7;
      r.add(tail);
      this.tail = tail;
    } else r.add(mesh(G.small, M, 0, 0.5, -0.45, 0.7, 0.7, 0.7));

    // tagger hat (hidden unless tagger)
    this.hat = new THREE.Group();
    this.hat.position.set(0.05, 0.5, 0);
    this.hat.rotation.z = -0.18;
    this.hat.add(mesh(G.hat, mat(0xff3b4f, { emissive: 0xff3b4f, emissiveIntensity: 0.25 }), 0, 0.3, 0));
    this.hat.add(mesh(G.small, mat(0xffffff), 0, 0.64, 0, 0.75, 0.75, 0.75));
    const band = mesh(new THREE.TorusGeometry(0.27, 0.05, 8, 20), mat(0xffd84a), 0, 0.07, 0);
    band.rotation.x = Math.PI / 2;
    this.hat.add(band);
    this.hat.visible = false;
    hd.add(this.hat);
  }

  setTagger(on) {
    this.tagger = on;
    this.hat.visible = on;
    this.updateRing();
  }

  setFlags(flags) {
    this.flags = flags;
    this.bubble.visible = !!(flags & 4);
    this.updateRing();
  }

  updateRing() {
    const speed = this.flags & 8;
    this.ring.visible = this.tagger || !!speed;
    this.ring.material.color.set(this.tagger ? 0xff3b4f : 0xffd84a);
  }

  setVisible(v) { this.group.visible = v; }

  // speed01: 0 = idle, 1 = running
  animate(dt, speed01, t) {
    this.phase += dt * (6 + 8 * speed01);
    const p = this.phase;
    const run = Math.min(1, speed01);
    const bob = Math.abs(Math.sin(p)) * 0.13 * run;
    this.rig.position.y = bob + (1 - run) * Math.sin(t * 2.2 + this.phase * 0.1) * 0.02;
    this.rig.rotation.x = 0.12 * run;
    this.feet[0].position.z = 0.06 + Math.sin(p) * 0.28 * run;
    this.feet[1].position.z = 0.06 - Math.sin(p) * 0.28 * run;
    this.feet[0].position.y = 0.1 + Math.max(0, Math.cos(p)) * 0.15 * run;
    this.feet[1].position.y = 0.1 + Math.max(0, -Math.cos(p)) * 0.15 * run;
    this.arms[0].position.z = 0.05 - Math.sin(p) * 0.2 * run;
    this.arms[1].position.z = 0.05 + Math.sin(p) * 0.2 * run;
    this.head.rotation.z = Math.sin(p * 0.5) * 0.06 * run;
    if (this.ears) for (const [i, e] of this.ears.entries()) e.rotation.x = -0.3 * run + Math.sin(p + i) * 0.1 * run;
    if (this.tail) this.tail.rotation.z = Math.sin(t * 4) * 0.4;
    if (this.bubble.visible) {
      this.bubble.rotation.y += dt;
      this.bubble.material.opacity = 0.22 + Math.sin(t * 5) * 0.06;
    }
    if (this.ring.visible) this.ring.scale.setScalar(1 + Math.sin(t * 6) * 0.06);
    // invulnerable flicker
    const inv = this.flags & 16;
    this.rig.visible = !inv || Math.floor(t * 10) % 2 === 0;
  }

  dispose() {
    if (this.label) { this.label.material.map.dispose(); this.label.material.dispose(); }
    this.group.removeFromParent();
  }
}
