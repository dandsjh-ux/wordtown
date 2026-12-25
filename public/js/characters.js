// Word Chase - animal characters with fur (bear, bunny, cat, pup) or feathers (chick)
import * as THREE from 'three';
import { Coat, skin, mergeSkin, feathers, plumage } from './fur.js';

const G = {
  body: new THREE.SphereGeometry(0.5, 26, 20),
  head: new THREE.SphereGeometry(0.52, 28, 22),
  eye: new THREE.SphereGeometry(0.1, 14, 12),
  shine: new THREE.SphereGeometry(0.03, 6, 5),
  small: new THREE.SphereGeometry(0.16, 14, 11),
  foot: new THREE.SphereGeometry(0.17, 14, 10),
  arm: new THREE.CapsuleGeometry(0.12, 0.2, 5, 12),
  bunnyEar: new THREE.CapsuleGeometry(0.115, 0.5, 6, 12),
  catEar: new THREE.ConeGeometry(0.19, 0.36, 12, 4),
  hat: new THREE.ConeGeometry(0.3, 0.62, 20),
  band: new THREE.TorusGeometry(0.27, 0.05, 8, 20),
  tail: new THREE.CapsuleGeometry(0.075, 0.62, 5, 10),
  whisker: new THREE.CylinderGeometry(0.004, 0.007, 0.36, 4),
  toe: new THREE.CapsuleGeometry(0.045, 0.17, 3, 7),
  ring: new THREE.RingGeometry(0.75, 0.95, 32),
  bubble: new THREE.SphereGeometry(1.15, 24, 18),
  beak: new THREE.ConeGeometry(0.115, 0.26, 12),
};

// Fur detail for everyone: 0 = off, 1 = full
let furDetail = 1;
export function setFurDetail(d) { furDetail = d; }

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
    // Natural-looking coat: pull very vivid picks slightly towards fur tones, keep them recognisable
    const hsl = c.getHSL({});
    const main = new THREE.Color().setHSL(hsl.h, hsl.s * 0.95, Math.max(0.2, Math.min(0.72, hsl.l)));
    const light = main.clone().lerp(new THREE.Color(0xfff6e8), 0.72);
    const dark = main.clone().multiplyScalar(avatar === 'chick' ? 0.62 : 0.42);
    const r = this.rig;
    this.head = new THREE.Group();
    this.head.position.y = 1.45;
    r.add(this.head);
    if (avatar === 'chick') this.buildChick(main, light, dark);
    else this.buildFurry(avatar, main, light, dark);
    this.buildFace(avatar);
    const hd = this.head;

    // tagger hat (hidden unless tagger)
    this.hat = new THREE.Group();
    this.hat.position.set(0.05, 0.5, 0);
    this.hat.rotation.z = -0.18;
    this.hat.add(mesh(G.hat, mat(0xff3b4f, { emissive: 0xff3b4f, emissiveIntensity: 0.25 }), 0, 0.3, 0));
    this.hat.add(mesh(G.small, mat(0xffffff), 0, 0.64, 0, 0.75, 0.75, 0.75));
    const band = mesh(G.band, mat(0xffd84a), 0, 0.07, 0);
    band.rotation.x = Math.PI / 2;
    this.hat.add(band);
    this.hat.visible = false;
    hd.add(this.hat);
  }

  buildFurry(avatar, main, light, dark) {
    const coat = this.coat = new Coat(main, light, dark, avatar);
    const r = this.rig, hd = this.head;
    const soft = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    // pear-shaped body with a pale tummy
    const body = G.body.clone();
    const p = body.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 - 0.2 * soft(-0.1, 0.5, p.getY(i)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    body.computeVertexNormals();
    const belly = (x, y, z) => soft(0.2, 0.36, z) * soft(0.36, 0.2, Math.abs(x)) * soft(0.42, 0.2, y);
    const parts = [skin(body, { sy: 0.98, sz: 0.92, tone: belly })];
    if (avatar === 'bunny') parts.push(skin(G.small, { y: -0.16, z: -0.47, sx: 1.05, sy: 1.05, sz: 1.05, tone: 1, fur: 1.6 }));
    else if (avatar === 'bear') parts.push(skin(G.small, { y: -0.2, z: -0.45, sx: 0.75, sy: 0.75, sz: 0.75 }));
    this.body = coat.mesh(mergeSkin(parts));
    this.body.position.y = 0.72;
    r.add(this.body);

    // head: cheeks, muzzle and ears are one skin, so the coat runs over the joins
    const face = (x, y, z) => soft(0.3, 0.46, z) * soft(0.05, -0.12, y) * (avatar === 'bear' ? 0.6 : 1);
    const sockets = (x, y, z) => (z > 0.3 && Math.hypot(Math.abs(x) - 0.19, y - 0.06) < 0.13 ? 0.12 : z > 0.3 ? 0.55 : 1); // short fur around the eyes
    const h = [skin(G.head, { sy: 0.94, sz: 0.95, tone: face, fur: sockets })];
    for (const s of [-1, 1]) h.push(skin(G.small, { x: s * 0.09, y: -0.15, z: 0.44, sx: 0.72, sy: 0.6, sz: 0.62, tone: 1, fur: 0.4 }));
    h.push(skin(G.small, { y: -0.25, z: 0.4, sx: 0.6, sy: 0.4, sz: 0.55, tone: 1, fur: 0.4 }));
    if (avatar === 'bear') {
      for (const s of [-1, 1]) h.push(skin(G.small, { x: s * 0.36, y: 0.4, z: -0.02, sx: 1.15, sy: 1.15, sz: 0.7 }), skin(G.small, { x: s * 0.36, y: 0.4, z: 0.07, sx: 0.66, sy: 0.66, sz: 0.4, tone: 1, fur: 0.35 }));
    } else if (avatar === 'cat') {
      for (const s of [-1, 1]) h.push(skin(G.catEar, { x: s * 0.3, y: 0.47, rz: -s * 0.35, sz: 0.55, fur: 0.45 }), skin(G.catEar, { x: s * 0.29, y: 0.45, z: 0.055, rz: -s * 0.35, sx: 0.62, sy: 0.72, sz: 0.4, tone: 3, fur: 0 }));
    }
    hd.add(coat.mesh(mergeSkin(h)));
    if (avatar === 'bunny') {
      const ear = mergeSkin([skin(G.bunnyEar, { y: 0.32, sz: 0.6, fur: 0.5 }), skin(G.bunnyEar, { y: 0.32, z: 0.05, sx: 0.58, sy: 0.84, sz: 0.36, tone: 3, fur: 0 })]);
      this.ears = [-1, 1].map((s) => { const e = coat.mesh(ear); e.position.set(s * 0.18, 0.4, -0.05); e.rotation.z = -s * 0.18; hd.add(e); return e; });
    } else if (avatar === 'pup') {
      const ear = skin(G.small, { y: -0.16, sx: 0.5, sy: 1.75, sz: 1.05, tone: 2, fur: 0.9 });
      this.ears = [-1, 1].map((s) => { const e = coat.mesh(ear); e.position.set(s * 0.47, 0.2, -0.02); e.rotation.z = s * 0.28; hd.add(e); return e; });
    }

    const arm = skin(G.arm, { tone: (x, y) => (y < -0.13 ? 1 : 0), fur: 0.75 });
    this.arms = [-1, 1].map((s) => { const a = coat.mesh(arm); a.position.set(s * 0.45, 0.78, 0.05); a.rotation.z = s * 0.42; r.add(a); return a; });
    const foot = skin(G.foot, { sx: 1.05, sy: 0.65, sz: 1.35, tone: (x, y, z) => (z > 0.12 ? 1 : 0), fur: 0.5 });
    this.feet = [-1, 1].map((s) => { const f = coat.mesh(foot); f.position.set(s * 0.2, 0.1, 0.06); this.group.add(f); return f; });
    if (avatar === 'cat' || avatar === 'pup') {
      const tail = coat.mesh(skin(G.tail, { y: 0.3, sx: avatar === 'pup' ? 1.25 : 1, sy: avatar === 'pup' ? 0.75 : 1.1, sz: avatar === 'pup' ? 1.25 : 1, tone: (x, y) => (y > 0.5 ? 1 : 0), fur: avatar === 'pup' ? 1.2 : 0.8 }));
      tail.position.set(0, 0.55, -0.4);
      tail.rotation.x = -0.6;
      r.add(tail);
      this.tail = tail;
    }
    coat.setShells(18);
  }

  buildChick(main, light, dark) {
    const r = this.rig, hd = this.head;
    const down = mat(main.clone().multiplyScalar(0.92).getHex(), { roughness: 1 });
    const mix = (a, b, t) => new THREE.Color().copy(a).lerp(b, Math.min(1, Math.max(0, t)));
    this.body = mesh(G.body, down, 0, 0.72, 0, 1, 0.95, 0.94);
    r.add(this.body);
    hd.add(mesh(G.head, down, 0, 0, 0, 0.96, 0.92, 0.94));
    const list = plumage({ r: [0.5, 0.475, 0.47], center: [0, 0.72, 0], count: 300, size: 0.25, colour: (p) => (p.z > 0.1 ? mix(main, light, (p.z - 0.1) * 1.6) : mix(main, dark, -p.z * 0.8)) });
    // tail fan
    for (let i = -3; i <= 3; i++) list.push({ p: new THREE.Vector3(i * 0.05, 0.62, -0.42), n: new THREE.Vector3(i * 0.2, 1, -0.3).normalize(), d: new THREE.Vector3(i * 0.22, 0.55 - Math.abs(i) * 0.05, -1).normalize(), s: 0.44, w: 0.7, c: mix(main, dark, 0.45) });
    this.plumes = [feathers(list)];
    r.add(this.plumes[0]);
    const faceGap = (p) => p.z > 0.32 && Math.hypot(Math.abs(p.x) - 0.18, p.y - 0.06) < 0.115;
    const hl = plumage({ r: [0.5, 0.48, 0.49], count: 330, size: 0.17, lift: 0.32, skip: (p) => faceGap(p) || (p.z > 0.42 && Math.abs(p.x) < 0.12 && p.y < 0.04 && p.y > -0.17), colour: (p) => mix(main, light, 0.1 + p.z * 0.5) });
    // crest
    for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.32; hl.push({ p: new THREE.Vector3(Math.sin(a) * 0.12, 0.42, -0.02 - Math.abs(i - 3) * 0.02), n: new THREE.Vector3(0, 0.25, 1), d: new THREE.Vector3(Math.sin(a), 1.1, -0.35).normalize(), s: 0.32 - Math.abs(i - 3) * 0.03, w: 0.55, c: mix(main, light, 0.35) }); }
    this.plumes.push(feathers(hl));
    hd.add(this.plumes[1]);
    // wings: short coverts over long flight feathers
    this.arms = [-1, 1].map((s) => {
      const w = new THREE.Group();
      const f = [], out = new THREE.Vector3(s, 0.15, 0.1).normalize();
      for (const [row, n, size, y] of [[0, 6, 0.46, -0.02], [1, 6, 0.34, 0.03], [2, 5, 0.24, 0.1]]) {
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1) - 0.5;
          f.push({ p: new THREE.Vector3(s * (0.03 + row * 0.025), y, 0.12 - t * 0.26), n: out, d: new THREE.Vector3(s * 0.12, -1, -0.35 - t * 0.9).normalize(), s: size, w: 0.62, c: mix(main, row ? light : dark, row ? row * 0.18 : 0.42) });
        }
      }
      const im = feathers(f);
      this.plumes.push(im);
      w.add(mesh(G.small, down, 0, 0, 0, 0.45, 0.9, 1), im);
      w.position.set(s * 0.45, 0.88, 0);
      w.rotation.z = s * 0.2;
      r.add(w);
      return w;
    });
    const scaly = mat(0xf0952a, { roughness: 0.6 });
    this.feet = [-1, 1].map((s) => {
      const f = new THREE.Group();
      for (const a of [-0.55, 0, 0.55]) { const t = mesh(G.toe, scaly, Math.sin(a) * 0.11, -0.05, 0.08 + Math.cos(a) * 0.05); t.rotation.set(Math.PI / 2, 0, -a); f.add(t); }
      f.add(mesh(G.toe, scaly, 0, 0.06, -0.02, 0.8, 1, 0.8));
      f.position.set(s * 0.17, 0.1, 0.06);
      this.group.add(f);
      return f;
    });
  }

  buildFace(avatar) {
    const hd = this.head;
    const black = mat(0x15101c, { roughness: 0.08 });
    const iris = mat({ bear: 0x5b3418, bunny: 0x6b3a22, cat: 0x7fae2e, pup: 0x4a2c17, chick: 0x2a1c14 }[avatar], { roughness: 0.12 });
    const white = mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 });
    for (const s of [-1, 1]) {
      const e = new THREE.Group();
      e.position.set(s * 0.19, 0.06, 0.45);
      e.rotation.y = s * 0.36;
      e.add(mesh(G.eye, black, 0, 0, 0, 1.06, 1.18, 0.62), mesh(G.eye, iris, 0, 0, 0.018, 0.88, 1, 0.58), mesh(G.eye, black, 0, 0, 0.034, avatar === 'cat' ? 0.34 : 0.62, 0.78, 0.5));
      e.add(mesh(G.shine, white, 0.032, 0.045, 0.078, 1.1, 1.1, 0.6), mesh(G.shine, white, -0.03, -0.035, 0.08, 0.55, 0.55, 0.5));
      for (const m of e.children) m.castShadow = false;
      hd.add(e);
    }
    if (avatar === 'chick') {
      const horn = mat(0xf59a23, { roughness: 0.45 }), low = mat(0xd97a12, { roughness: 0.5 });
      const up = mesh(G.beak, horn, 0, -0.05, 0.55, 1.05, 1, 0.62), dn = mesh(G.beak, low, 0, -0.1, 0.52, 0.8, 0.75, 0.4);
      up.rotation.x = Math.PI / 2 + 0.12; dn.rotation.x = Math.PI / 2 + 0.2;
      hd.add(up, dn);
      return;
    }
    const nose = mat({ bear: 0x241a20, bunny: 0xe98a9d, cat: 0xe07a8a, pup: 0x1c171c }[avatar], { roughness: 0.22 });
    const big = avatar === 'bear' || avatar === 'pup';
    hd.add(mesh(G.eye, nose, 0, -0.06, 0.56, big ? 0.92 : 0.62, big ? 0.66 : 0.48, 0.5));
    hd.add(mesh(G.eye, black, 0, -0.15, 0.545, 0.07, 0.6, 0.1));
    if (avatar === 'cat' || avatar === 'bunny') {
      const wm = mat(0xf7f4ee, { roughness: 0.5 });
      for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) {
        const w = mesh(G.whisker, wm, s * 0.32, -0.14 + i * 0.045, 0.5);
        w.rotation.set(0, -s * 0.35, Math.PI / 2 + s * i * 0.16);
        w.castShadow = false;
        hd.add(w);
      }
    }
  }

  // Fewer fur layers when the character is small on screen
  setDetail(distance) {
    if (this.coat) this.coat.setShells(Math.round((distance < 9 ? 18 : distance < 18 ? 12 : distance < 32 ? 8 : 4) * furDetail));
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
    // the coat streams back while running and ripples a little when idle
    if (this.coat) this.coat.sway(Math.sin(t * 1.7 + this.phase * 0.2) * 0.12, -0.55 + 0.25 * Math.min(1, speed01), -0.75 * Math.min(1, speed01));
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
    if (this.tail) this.tail.rotation.z = Math.sin(t * (this.avatar === 'pup' ? 11 : 3)) * (this.avatar === 'pup' ? 0.5 : 0.35);
    if (this.plumes) for (const [i, w] of this.arms.entries()) w.rotation.z = (i ? 1 : -1) * (0.2 + (0.35 + 0.35 * Math.sin(p * 2)) * run); // flap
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
    if (this.coat) this.coat.dispose();
    if (this.plumes) for (const f of this.plumes) f.dispose();
    this.bubble.material.dispose();
    this.ring.material.dispose();
    if (this.label) { this.label.material.map.dispose(); this.label.material.dispose(); }
    this.group.removeFromParent();
  }
}
