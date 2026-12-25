// Word Chase - fur and feather coats for the characters
//
// Fur uses the classic "shell" technique: the skin is drawn several times, each copy pushed a
// little further out, keeping only the pixels that belong to a strand tall enough to reach it.
// All copies are one instanced draw call per body part, and far-away characters use fewer copies.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { furTexture, featherTexture } from './textures.js';

const MAX_SHELLS = 18;
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Color();

export const PATTERN = { bear: 0, bunny: 1, cat: 2, pup: 3 };

// Build one skin piece. tone(x,y,z) returns 0 main, 1 light, 2 dark, 3 pink (fractions blend 0..1 only);
// fur = strand length multiplier.
export function skin(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, tone = 0, fur = 1 } = {}) {
  const g = geo.clone();
  g.deleteAttribute('uv');
  g.applyMatrix4(_m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  const p = g.attributes.position, n = p.count, t = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    t[i * 2] = typeof tone === 'function' ? tone(p.getX(i), p.getY(i), p.getZ(i)) : tone;
    t[i * 2 + 1] = typeof fur === 'function' ? fur(p.getX(i), p.getY(i), p.getZ(i)) : fur;
  }
  g.setAttribute('aSkin', new THREE.BufferAttribute(t, 2));
  return g;
}
export const mergeSkin = (parts) => mergeGeometries(parts);

const PATTERN_GLSL = `
  uniform sampler2D tFur; uniform vec3 uMain, uLight, uDark; uniform float uPattern;
  varying vec3 vBase; varying vec3 vBaseN; varying vec2 vSkin; varying float vH;
  // project the strand map along the main axis of the surface so strands never stretch
  vec2 furUv() { vec3 a = abs(vBaseN); return a.y > a.x && a.y > a.z ? vBase.xz : a.x > a.z ? vBase.zy + 0.37 : vBase.xy + 0.71; }
  vec3 coat(vec3 tuft) {
    vec3 c = vSkin.x < 1.5 ? mix(uMain, uLight, clamp(vSkin.x, 0.0, 1.0)) : vSkin.x < 2.5 ? uDark : vec3(0.93, 0.42, 0.5);
    float n = tuft.b - 0.5;
    if (vSkin.x < 0.8) {
      if (uPattern > 1.5 && uPattern < 2.5) { // tabby stripes, fading out towards the belly
        float s = sin(vBase.y * 21.0 + abs(vBase.x) * 7.0 + n * 7.0);
        c = mix(c, uDark, 0.8 * smoothstep(0.25, 0.7, s) * smoothstep(0.32, -0.1, vBase.z));
      } else if (uPattern > 2.5) { // big soft patches
        float s = sin(vBase.x * 5.5 + 1.0) * sin(vBase.y * 4.5 + 0.6) * cos(vBase.z * 4.0 - 0.8);
        c = mix(c, uDark, smoothstep(0.22, 0.34, s + n * 0.3));
      } else c = mix(c, uDark, 0.35 * smoothstep(0.05, 0.45, -vBase.z)); // darker back
    }
    return c * (0.86 + 0.28 * tuft.g) * (0.9 + 0.35 * n);
  }`;

export class Coat {
  constructor(main, light, dark, avatar) {
    this.u = {
      tFur: { value: furTexture() }, uMain: { value: main }, uLight: { value: light }, uDark: { value: dark },
      uPattern: { value: PATTERN[avatar] ?? 0 }, uShells: { value: MAX_SHELLS }, uLen: { value: avatar === 'bear' ? 0.115 : avatar === 'bunny' ? 0.1 : 0.085 },
      uSway: { value: new THREE.Vector3(0, -0.6, 0) },
    };
    this.skinMat = this.material(false);
    this.furMat = this.material(true);
    this.furs = [];
  }

  material(shell) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
          attribute vec2 aSkin; varying vec3 vBase; varying vec3 vBaseN; varying vec2 vSkin; varying float vH;
          uniform float uShells, uLen; uniform vec3 uSway;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vBase = position; vBaseN = normal; vSkin = aSkin; vH = 0.0;
          ${shell ? `vH = (float(gl_InstanceID) + 1.0) / uShells;
          transformed += (normal * vH + uSway * vH * vH) * uLen * aSkin.y;` : ''}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${PATTERN_GLSL}`)
        .replace('#include <color_fragment>', `
          vec4 tuft = texture2D(tFur, furUv() * 1.15);
          ${shell ? 'if (vSkin.y < 0.05 || tuft.r * (0.8 + 0.4 * tuft.b) < vH) discard;' : ''}
          // roots sit in shadow, tips catch the light
          diffuseColor.rgb = coat(tuft.rgb) * ${shell ? 'mix(0.5, 1.16, vH)' : 'mix(1.0, 0.5, min(1.0, vSkin.y))'};`)
        .replace('#include <opaque_fragment>', `
          ${shell ? 'float rim = 1.0 - abs(dot(normal, normalize(vViewPosition))); outgoingLight += diffuseColor.rgb * rim * rim * 0.35 * vH;' : ''}
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `coat:${shell}`;
    return m;
  }

  // Returns a group with the skin and (unless furless) its fur
  mesh(geo) {
    const grp = new THREE.Group();
    const base = new THREE.Mesh(geo, this.skinMat);
    base.castShadow = true; base.receiveShadow = true;
    const fur = new THREE.InstancedMesh(geo, this.furMat, MAX_SHELLS);
    for (let i = 0; i < MAX_SHELLS; i++) fur.setMatrixAt(i, _m.identity());
    fur.receiveShadow = true;
    fur.raycast = () => {};
    grp.add(base, fur);
    this.furs.push(fur);
    return grp;
  }

  setShells(n) {
    n = Math.max(0, Math.min(MAX_SHELLS, n));
    if (n === this.shells) return;
    this.shells = n;
    this.u.uShells.value = Math.max(1, n);
    for (const f of this.furs) { f.count = n; f.visible = n > 0; }
  }

  sway(x, y, z) { this.u.uSway.value.set(x, y, z); }

  dispose() { this.skinMat.dispose(); this.furMat.dispose(); for (const f of this.furs) f.dispose(); }
}

// ---------------------------------------------------------------- feathers
let featherGeo = null;
function featherGeometry() {
  if (featherGeo) return featherGeo;
  // unit feather: quill at the origin, pointing down -y, bulging out along +z
  const g = new THREE.PlaneGeometry(1, 1, 2, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + 0.5; // y: 0 quill .. 1 tip after flipping
    p.setXYZ(i, x * 0.62, -y, 0.16 * Math.sin(y * 2.4) - x * x * 0.45);
  }
  g.computeVertexNormals();
  return (featherGeo = g);
}

let featherMat = null;
function featherMaterial() {
  return (featherMat ||= new THREE.MeshStandardMaterial({ map: featherTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 }));
}

// list: [{ p: position, n: outward normal, d: direction the tip points, s: size, w: width, c: colour }]
export function feathers(list) {
  const im = new THREE.InstancedMesh(featherGeometry(), featherMaterial(), list.length);
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  list.forEach((f, i) => {
    Y.copy(f.d).negate().normalize();
    X.crossVectors(Y, f.n).normalize();
    Z.crossVectors(X, Y).normalize();
    _m.makeBasis(X.multiplyScalar(f.s * (f.w || 1)), Y.multiplyScalar(f.s), Z.multiplyScalar(f.s));
    _m.setPosition(f.p);
    im.setMatrixAt(i, _m);
    im.setColorAt(i, f.c);
  });
  im.receiveShadow = true;
  im.raycast = () => {};
  return im;
}

// Overlapping rows of feathers over an ellipsoid, tips lying downwards and backwards like a real coat
export function plumage({ r, center = [0, 0, 0], count, size, colour, skip = () => false, lift = 0.25 }) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const v = 1 - 2 * (i + 0.5) / count, a = i * 2.39996, q = Math.sqrt(1 - v * v);
    _n.set(Math.cos(a) * q, v, Math.sin(a) * q);
    const p = new THREE.Vector3(_n.x * r[0], _n.y * r[1], _n.z * r[2]);
    if (skip(p)) continue;
    const n = new THREE.Vector3(_n.x / r[0], _n.y / r[1], _n.z / r[2]).normalize();
    const d = _v.set(0, -1, -0.45).addScaledVector(n, -_v.dot(n)).normalize().addScaledVector(n, lift).clone();
    const jitter = Math.sin(i * 12.9898) * 43758.5453, rnd = jitter - Math.floor(jitter);
    d.addScaledVector(_v.crossVectors(n, d), (rnd - 0.5) * 0.45);
    out.push({ p: p.add(_v.fromArray(center)).clone(), n, d, s: size * (0.85 + 0.3 * rnd), w: 1, c: _c.copy(colour(p)).multiplyScalar(0.9 + 0.22 * rnd).clone() });
  }
  return out;
}
