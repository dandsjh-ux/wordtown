// Word Chase - transient visual effects (pulse waves, reveal arrows, beams, bursts)
import * as THREE from 'three';
import { makeLabel } from './characters.js';

const ringGeo = new THREE.RingGeometry(0.9, 1.0, 48);
const beamGeo = new THREE.CylinderGeometry(0.35, 0.6, 14, 16, 1, true);
const burstGeo = new THREE.IcosahedronGeometry(0.12, 0);
const arrowShape = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, 0.75); s.lineTo(0.45, 0.05); s.lineTo(0.17, 0.05); s.lineTo(0.17, -0.55);
  s.lineTo(-0.17, -0.55); s.lineTo(-0.17, 0.05); s.lineTo(-0.45, 0.05); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
  g.center();
  g.rotateX(-Math.PI / 2); // lie flat, pointing towards -z
  return g;
})();

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.arrows = [];
  }

  clear() {
    for (const it of this.items) it.obj.removeFromParent();
    this.items = [];
    this.clearArrows();
  }

  // Expanding ring on the ground
  wave(x, z, color = 0xff3b4f, maxR = 30, dur = 1.2, y = 0.15) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    this.scene.add(m);
    this.items.push({ obj: m, t: 0, dur, update: (k) => { m.scale.setScalar(0.5 + k * maxR); m.material.opacity = 0.8 * (1 - k); } });
  }

  // Tall light beam (visible through roofs) marking a revealed runner
  beam(x, z, color, dur = 3) {
    const c = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45);
    const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.4, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
    m.position.set(x, 7, z);
    m.renderOrder = 20;
    this.scene.add(m);
    this.wave(x, z, color, 4, Math.min(dur, 1.5), 0.4);
    this.items.push({ obj: m, t: 0, dur, update: (k, t) => { m.material.opacity = 0.38 * (1 - k * k) * (0.7 + 0.3 * Math.sin(t * 10)); } });
  }

  burst(x, y, z, color, n = 14, speed = 4) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
    const group = new THREE.Group();
    const vel = [];
    for (let i = 0; i < n; i++) {
      const p = new THREE.Mesh(burstGeo, mat);
      p.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const up = 0.4 + Math.random();
      vel.push(new THREE.Vector3(Math.cos(a) * speed * (0.5 + Math.random() * 0.5), up * speed, Math.sin(a) * speed * (0.5 + Math.random() * 0.5)));
      group.add(p);
    }
    this.scene.add(group);
    this.items.push({
      obj: group, t: 0, dur: 0.9,
      update: (k, _t, dt) => {
        group.children.forEach((p, i) => {
          vel[i].y -= 12 * dt;
          p.position.addScaledVector(vel[i], dt);
          p.scale.setScalar(1 - k);
        });
        mat.opacity = 1 - k;
      },
    });
  }

  // Floating text in 3D (e.g. "+20 TAG!")
  floatText(text, x, y, z, color = '#ff3b4f') {
    const sp = makeLabel(text, color);
    sp.position.set(x, y, z);
    sp.scale.multiplyScalar(1.6);
    sp.material.depthTest = false;
    this.scene.add(sp);
    this.items.push({ obj: sp, t: 0, dur: 1.4, update: (k) => { sp.position.y = y + k * 2; sp.material.opacity = 1 - k * k; } });
  }

  // Reveal pulse arrows around the tagger, each pointing at a runner's revealed position
  showArrows(targets, dur) {
    this.clearArrows();
    for (const t of targets) {
      const group = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: t.color, transparent: true, depthTest: false });
      const arrow = new THREE.Group();
      const fill = new THREE.Mesh(arrowShape, mat);
      fill.renderOrder = 31;
      fill.position.y = 0.05;
      const outline = new THREE.Mesh(arrowShape, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false }));
      outline.scale.set(1.3, 1, 1.25);
      outline.renderOrder = 30;
      arrow.add(outline, fill);
      arrow.position.z = -3.2;
      arrow.scale.setScalar(1.5);
      group.add(arrow);
      const label = makeLabel(`${t.name}${t.hidden ? ' 🏠' : ''}`, t.color);
      label.material.depthTest = false;
      label.position.set(0, 1.0, -5.2);
      label.renderOrder = 31;
      group.add(label);
      this.scene.add(group);
      this.arrows.push({ group, mat, label, target: t, until: performance.now() + dur });
    }
  }

  clearArrows() {
    for (const a of this.arrows) { a.group.removeFromParent(); a.group.traverse((o) => { if (o.material) o.material.dispose(); }); a.label.material.map.dispose(); }
    this.arrows = [];
  }

  update(dt, t, playerPos) {
    const now = performance.now();
    this.items = this.items.filter((it) => {
      it.t += dt;
      const k = Math.min(1, it.t / it.dur);
      it.update(k, t, dt);
      if (k >= 1) { it.obj.removeFromParent(); return false; }
      return true;
    });
    if (this.arrows.length) {
      for (const a of this.arrows) {
        const left = (a.until - now) / 1000;
        a.group.position.set(playerPos.x, playerPos.y + 0.35, playerPos.z);
        const dx = a.target.x - playerPos.x, dz = a.target.z - playerPos.z;
        a.group.rotation.y = Math.atan2(-dx, -dz);
        const dist = Math.hypot(dx, dz);
        a.group.children[0].position.z = -3.2 - Math.sin(t * 8) * 0.3;
        a.mat.opacity = Math.min(1, left * 2);
        a.group.children[0].children[0].material.opacity = a.mat.opacity;
        a.label.material.opacity = a.mat.opacity;
        a.label.visible = dist > 5;
      }
      if (this.arrows[0] && now > this.arrows[0].until) this.clearArrows();
    }
  }
}
