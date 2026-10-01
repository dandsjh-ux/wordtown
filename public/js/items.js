// Word Chase - floating word cards and power-up pickups
import * as THREE from 'three';
import { roundRect } from './characters.js';

const CARD_COLORS = ['#ff7a59', '#5b7cfa', '#2fa58c', '#f5a524', '#b07cff', '#ff6fa8', '#36b3e0'];

function wordTexture(text) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = '600 56px Fredoka, Nunito, sans-serif';
  ctx.font = font;
  const tw = Math.ceil(ctx.measureText(text).width);
  const w = tw + 64, h = 96;
  c.width = w; c.height = h;
  const border = CARD_COLORS[Math.floor(Math.random() * CARD_COLORS.length)];
  // shadow
  ctx.fillStyle = 'rgba(40,30,80,0.25)';
  roundRect(ctx, 4, 12, w - 8, h - 16, 30); ctx.fill();
  ctx.fillStyle = border;
  roundRect(ctx, 4, 4, w - 8, h - 16, 30); ctx.fill();
  ctx.fillStyle = '#fffdf7';
  roundRect(ctx, 10, 10, w - 20, h - 28, 24); ctx.fill();
  ctx.font = font;
  ctx.fillStyle = '#2d2a4a';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, w / 2, (h - 12) / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, aspect: w / h };
}

const ringGeo = new THREE.RingGeometry(0.55, 0.75, 24);
const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false });
const gemGeo = new THREE.OctahedronGeometry(0.16, 0);
const gemMat = new THREE.MeshStandardMaterial({ color: 0xffd84a, emissive: 0xffb800, emissiveIntensity: 0.6, roughness: 0.3 });

export class WordItem {
  constructor({ id, x, z, text }, y = 0.25) {
    this.id = id;
    this.text = text;
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    const { tex, aspect } = wordTexture(text);
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    const h = 0.95;
    this.baseScale = new THREE.Vector2(h * aspect, h);
    this.sprite.scale.set(this.baseScale.x, this.baseScale.y, 1);
    this.sprite.position.y = 1.5;
    this.sprite.renderOrder = 5;
    this.group.add(this.sprite);
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.05;
    this.group.add(this.ring);
    this.gem = new THREE.Mesh(gemGeo, gemMat);
    this.gem.position.y = 0.75;
    this.group.add(this.gem);
    this.phase = Math.random() * 10;
    this.dying = 0;
    this.spawnT = 0;
  }

  update(dt, t, camPos) {
    if (this.dying > 0) {
      this.dying -= dt;
      const k = Math.max(0, this.dying / 0.45);
      this.sprite.material.opacity = k;
      this.sprite.position.y += dt * 3;
      this.sprite.scale.set(this.baseScale.x * (1.6 - 0.6 * k), this.baseScale.y * (1.6 - 0.6 * k), 1);
      return this.dying > 0;
    }
    this.spawnT = Math.min(1, this.spawnT + dt * 2.5);
    const s = easeOutBack(this.spawnT);
    this.sprite.position.y = 1.5 + Math.sin(t * 2 + this.phase) * 0.12;
    this.sprite.scale.set(this.baseScale.x * s, this.baseScale.y * s, 1);
    this.gem.rotation.y = t * 2 + this.phase;
    this.gem.position.y = 0.7 + Math.sin(t * 2 + this.phase) * 0.08;
    // fade out far-away words to keep the screen readable
    const d = camPos.distanceTo(this.group.position);
    const vis = d < 70;
    this.group.visible = vis;
    if (vis) this.sprite.material.opacity = Math.min(1, (70 - d) / 12);
    return true;
  }

  collect() { this.dying = 0.45; this.ring.visible = false; this.gem.visible = false; }

  dispose() {
    this.sprite.material.map.dispose();
    this.sprite.material.dispose();
    this.group.removeFromParent();
  }
}

function easeOutBack(x) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

// ---------------------------------------------------------------- power-ups
export const POWERUP_INFO = {
  speed: { color: 0xffc83a, label: 'Speed boost', emoji: '⚡' },
  shield: { color: 0x48b9ff, label: 'Shield', emoji: '🛡️' },
  blink: { color: 0xb07cff, label: 'Blink', emoji: '✨' },
};

function boltGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0.1, 0.55); s.lineTo(-0.3, -0.02); s.lineTo(-0.02, -0.02); s.lineTo(-0.15, -0.55);
  s.lineTo(0.32, 0.08); s.lineTo(0.04, 0.08); s.lineTo(0.22, 0.55); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
  g.center();
  return g;
}
function shieldGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.5);
  s.quadraticCurveTo(0.2, 0.42, 0.42, 0.45);
  s.quadraticCurveTo(0.45, -0.15, 0, -0.55);
  s.quadraticCurveTo(-0.45, -0.15, -0.42, 0.45);
  s.quadraticCurveTo(-0.2, 0.42, 0, 0.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
  g.center();
  return g;
}

const PU_GEO = {
  speed: boltGeometry(),
  shield: shieldGeometry(),
  blink: new THREE.TorusKnotGeometry(0.26, 0.08, 64, 8, 2, 3),
};
const haloGeo = new THREE.SphereGeometry(0.62, 18, 14);
const padGeo = new THREE.CylinderGeometry(0.75, 0.85, 0.12, 20);

export class PowerupItem {
  constructor({ id, x, z, type }, y = 0.25) {
    this.id = id;
    this.type = type;
    const info = POWERUP_INFO[type];
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    this.icon = new THREE.Mesh(PU_GEO[type], new THREE.MeshStandardMaterial({ color: info.color, emissive: info.color, emissiveIntensity: 0.55, roughness: 0.35 }));
    this.icon.position.y = 1.1;
    this.icon.castShadow = true;
    this.group.add(this.icon);
    this.halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ color: info.color, transparent: true, opacity: 0.22, depthWrite: false }));
    this.halo.position.y = 1.1;
    this.group.add(this.halo);
    const pad = new THREE.Mesh(padGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: info.color, emissiveIntensity: 0.35 }));
    pad.position.y = 0.06;
    pad.receiveShadow = true;
    this.group.add(pad);
    this.phase = Math.random() * 6;
    this.dying = 0;
  }

  update(dt, t) {
    if (this.dying > 0) {
      this.dying -= dt;
      const k = Math.max(0, this.dying / 0.4);
      this.icon.scale.setScalar(1 + (1 - k) * 1.5);
      this.halo.material.opacity = 0.22 * k;
      this.icon.position.y += dt * 4;
      return this.dying > 0;
    }
    this.icon.rotation.y = t * 2.2 + this.phase;
    this.icon.position.y = 1.1 + Math.sin(t * 3 + this.phase) * 0.15;
    this.halo.position.y = this.icon.position.y;
    this.halo.scale.setScalar(1 + Math.sin(t * 4 + this.phase) * 0.08);
    return true;
  }

  collect() { this.dying = 0.4; }

  dispose() {
    this.icon.material.dispose();
    this.halo.material.dispose();
    this.group.removeFromParent();
  }
}
