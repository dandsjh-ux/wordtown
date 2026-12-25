// Word Chase - builds the 3D neighbourhood from the shared map description
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BLOCK, ROAD, SIDEWALK, WALL_T, WALL_H, DOOR_W, HOUSE_W, HOUSE_D, isFree, houseAt, mulberry32,
} from '/shared/map.js';
import { L, LAYER_SCALE, townMaterial, leafTexture, shadowTexture, uTime } from './textures.js';

export const PALETTE = {
  road: 0x706e84,
  roadLine: 0xe9e7f5,
  sidewalk: 0xb9c4da,
  curb: 0xa4afc8,
  grass: 0x86c766,
  grassDark: 0x62bb45,
  outerGrass: 0x7dbd60,
  trunk: 0x8a5a3b,
  leaf: [0x68c152, 0x58b04a, 0x7fc95a, 0x4c9f45],
  trim: 0xf28b3c,
  glass: 0x9fd8ff,
  wood: 0xd9a066,
  fence: 0xfdfcf6,
  paving: 0xe8dcc0,
};

// ---------------------------------------------------------------- geometry helpers
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const _s = new THREE.Vector3();

// Give a geometry its colour and surface texture. `color` is a hex colour or [hex, layer].
// Texture coordinates come from projecting each triangle along its main axis in local space,
// so planks, bricks and shingles follow the part however it gets rotated afterwards.
export function paint(geo, color, layer = L.PLAIN) {
  if (Array.isArray(color)) [color, layer] = color;
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
  if (!g.attributes.aTex) {
    const tex = new Float32Array(n * 3), k = LAYER_SCALE[layer];
    let flip = false;
    if (layer === L.WOOD || layer === L.BARK) { g.computeBoundingBox(); g.boundingBox.getSize(_s); }
    for (let i = 0; i < n; i += 3) {
      const nx = Math.abs(nor.getX(i) + nor.getX(i + 1) + nor.getX(i + 2));
      const ny = Math.abs(nor.getY(i) + nor.getY(i + 1) + nor.getY(i + 2));
      const nz = Math.abs(nor.getZ(i) + nor.getZ(i + 1) + nor.getZ(i + 2));
      const ax = ny >= nx && ny >= nz ? 1 : nx >= nz ? 0 : 2;
      if (layer === L.WOOD || layer === L.BARK) flip = ax === 1 ? _s.x > _s.z : ax === 0 ? _s.z > _s.y : _s.x > _s.y;
      for (let j = i; j < i + 3; j++) {
        const u = ax === 0 ? pos.getZ(j) : pos.getX(j), v = ax === 1 ? pos.getZ(j) : pos.getY(j);
        tex[j * 3] = (flip ? v : u) * k; tex[j * 3 + 1] = (flip ? u : v) * k; tex[j * 3 + 2] = layer;
      }
    }
    g.setAttribute('aTex', new THREE.BufferAttribute(tex, 3));
  }
  _c.set(color);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

// Create a positioned, rotated, scaled & coloured geometry part
export function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
  const g = paint(geo, color);
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _m.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(1, 1, 1));
  return g.applyMatrix4(_m);
}

// Darken vertex colours towards the bottom: cheap baked ambient occlusion
function shade(geo, y0, y1, low, high = 1) {
  const p = geo.attributes.position, c = geo.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const k = low + (high - low) * Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0)));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return geo;
}

function transformed(geo, x, y, z, ry = 0, s = 1) {
  const g = geo.clone();
  _e.set(0, ry, 0);
  _q.setFromEuler(_e);
  _m.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(s, s, s));
  g.applyMatrix4(_m);
  return g;
}

export function merge(parts) {
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
}


const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const wood = (c) => [c, L.WOOD], paintc = (c) => [c, L.PAINT], stone = (c) => [c, L.STONE], glass = [0x9fd8ff, L.GLASS];
const cyl = (rt, rb, h, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s);
const sph = (r, ws = 12, hs = 9) => new THREE.SphereGeometry(r, ws, hs);

// ---------------------------------------------------------------- prop prototypes
const protoCache = new Map();
function proto(type, color) {
  const key = `${type}:${color ?? ''}`;
  if (protoCache.has(key)) return protoCache.get(key);
  let g;
  switch (type) {
    case 'tree': g = canopy(TREE_BLOBS, color, 3, [
      part(cyl(0.17, 0.3, 1.6, 9), [PALETTE.trunk, L.BARK], 0, 0.8, 0),
      part(cyl(0.07, 0.12, 1.0, 6), [PALETTE.trunk, L.BARK], 0.3, 1.75, 0.05, 0, 0, -0.7),
      part(cyl(0.07, 0.12, 1.0, 6), [PALETTE.trunk, L.BARK], -0.28, 1.7, -0.1, 0.2, 0, 0.7),
      ...[0, 1, 2, 3].map((k) => part(sph(0.14, 6, 4), [PALETTE.trunk, L.BARK], Math.cos(k * 1.57 + 0.4) * 0.27, 0.05, Math.sin(k * 1.57 + 0.4) * 0.27, 0, 0, 0, 1, 0.8, 1)),
    ]); break;
    case 'farTree': g = canopy(TREE_BLOBS, color, 1, [part(cyl(0.18, 0.3, 1.6, 5), [PALETTE.trunk, L.BARK], 0, 0.8, 0)]); break;
    case 'pine': g = merge([
      part(cyl(0.14, 0.26, 1.2, 6), [PALETTE.trunk, L.BARK], 0, 0.6, 0),
      ...[[1.35, 1.5, 1.5], [1.1, 1.4, 2.35], [0.8, 1.3, 3.15], [0.45, 1.0, 3.85]].map(([r, hh, y]) => shade(part(cyl(0, r, hh, 9), [color, L.LEAF], 0, y, 0, 0, y, 0), y - hh / 2, y + hh / 2, 0.55, 1.1)),
    ]); break;
    case 'bush': g = canopy(BUSH_BLOBS, color, 2, []); break;
    case 'tuft': case 'bloom': {
      const pos = [], col = [], tex = [], nor = [];
      const add = (pts, c) => pts.forEach((q, i) => { pos.push(...q); _c.set(c[i]); col.push(_c.r, _c.g, _c.b); tex.push(0, 0, L.PLAIN); nor.push(0, 1, 0); });
      const blades = type === 'tuft' ? 6 : 2;
      for (let i = 0; i < blades; i++) {
        const a = i * 2.4, r = 0.05 + 0.03 * i, x = Math.cos(a) * r, z = Math.sin(a) * r, wx = -Math.sin(a) * 0.035, wz = Math.cos(a) * 0.035, hh = 0.24 + 0.05 * (i % 3);
        add([[x - wx, 0, z - wz], [x + wx, 0, z + wz], [x * 2.6, hh, z * 2.6]], [0x5fa348, 0x5fa348, 0xa5dc7c]);
      }
      if (type === 'bloom') for (let i = 0; i < 5; i++) {
        const a = i * 1.2566, c = Math.cos(a), q = Math.sin(a);
        add([[0, 0.3, 0], [c * 0.12 - q * 0.05, 0.33, q * 0.12 + c * 0.05], [c * 0.12 + q * 0.05, 0.33, q * 0.12 - c * 0.05]], [0xffc93a, 0xffffff, 0xffffff]);
      }
      g = new THREE.BufferGeometry();
      for (const [n, a] of [['position', pos], ['color', col], ['aTex', tex], ['normal', nor]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
      break;
    }
    case 'lamp': g = merge([
      part(cyl(0.16, 0.2, 0.3, 10), paintc(0x8e9ab5), 0, 0.15, 0),
      part(cyl(0.08, 0.1, 4.2, 8), paintc(0xe6edf6), 0, 2.2, 0),
      part(box(0.12, 0.12, 1.1), paintc(0xe6edf6), 0, 4.25, 0.5),
      part(box(0.45, 0.22, 0.7), paintc(0xe6edf6), 0, 4.2, 1.0),
      part(box(0.38, 0.06, 0.6), 0xfff4b8, 0, 4.07, 1.0),
    ]); break;
    case 'hydrant': g = merge([
      part(cyl(0.2, 0.24, 0.65, 10), paintc(0xe63946), 0, 0.33, 0),
      part(sph(0.21, 10, 6), paintc(0xe63946), 0, 0.66, 0),
      part(cyl(0.08, 0.08, 0.6, 8), paintc(0xc92a3a), 0, 0.42, 0, 0, 0, Math.PI / 2),
      part(cyl(0.27, 0.27, 0.08, 10), paintc(0xc92a3a), 0, 0.06, 0),
    ]); break;
    case 'trash': g = merge([
      part(cyl(0.33, 0.28, 0.85, 12), paintc(0xb6c2d2), 0, 0.43, 0),
      part(cyl(0.37, 0.37, 0.08, 12), paintc(0x8d9bb0), 0, 0.88, 0),
      part(box(0.2, 0.06, 0.06), paintc(0x8d9bb0), 0, 0.95, 0),
    ]); break;
    case 'mailbox': g = merge([
      part(box(0.12, 1.0, 0.12), wood(0xf7f3e8), 0, 0.5, 0),
      part(box(0.42, 0.36, 0.62), paintc(color), 0, 1.1, 0),
      part(cyl(0.21, 0.21, 0.62, 12, 1), paintc(color), 0, 1.28, 0, Math.PI / 2, 0, 0),
      part(box(0.04, 0.3, 0.06), 0xffd84a, 0.24, 1.35, -0.15),
    ]); break;
    case 'flowerpot': g = merge([
      part(cyl(0.34, 0.25, 0.45, 10), stone(0xd9733e), 0, 0.23, 0),
      part(cyl(0.38, 0.38, 0.1, 10), 0xe88651, 0, 0.45, 0),
      part(sph(0.33, 9, 7), [0x52b843, L.LEAF], 0, 0.62, 0),
      part(sph(0.11, 6, 5), color, 0.15, 0.85, 0.1),
      part(sph(0.11, 6, 5), color, -0.14, 0.82, 0.05),
      part(sph(0.11, 6, 5), color, 0.02, 0.88, -0.15),
      part(sph(0.1, 6, 5), color, 0.05, 0.78, 0.2),
    ]); break;
    case 'cone': g = merge([
      part(box(0.55, 0.06, 0.55), 0xf26b1d, 0, 0.03, 0),
      part(cyl(0.05, 0.22, 0.7, 10), 0xf26b1d, 0, 0.4, 0),
      part(cyl(0.12, 0.155, 0.14, 10), 0xffffff, 0, 0.42, 0),
    ]); break;
    case 'barrier': {
      const parts = [
        part(box(0.1, 1.0, 0.5), wood(0x8a5a3b), -0.95, 0.5, 0, 0.2, 0, 0),
        part(box(0.1, 1.0, 0.5), wood(0x8a5a3b), 0.95, 0.5, 0, 0.2, 0, 0),
        part(sph(0.1, 8, 6), 0xffc23a, -0.95, 1.08, 0),
        part(sph(0.1, 8, 6), 0xffc23a, 0.95, 1.08, 0),
      ];
      for (let i = 0; i < 6; i++) parts.push(part(box(0.38, 0.32, 0.1), i % 2 ? 0xffffff : 0xe8414a, -0.95 + 0.19 + i * 0.38, 0.75, 0.06));
      g = merge(parts);
      break;
    }
    case 'bench': g = merge([
      part(box(2.0, 0.1, 0.6), wood(0xc98a4b), 0, 0.5, 0),
      part(box(2.0, 0.45, 0.1), wood(0xc98a4b), 0, 0.82, -0.28),
      part(box(0.1, 0.5, 0.55), paintc(0x5a5f78), -0.85, 0.25, 0),
      part(box(0.1, 0.5, 0.55), paintc(0x5a5f78), 0.85, 0.25, 0),
    ]); break;
    case 'flowerbed': {
      const parts = [part(box(3.4, 0.3, 1.4), wood(0x9a6a45), 0, 0.15, 0), part(box(3.2, 0.1, 1.2), [0x6b4a2e, L.SOIL], 0, 0.31, 0)];
      const cols = [0xff8ad8, 0xffd84a, 0xb07cff, 0xff6b6b, 0xffffff];
      for (let i = 0; i < 12; i++) {
        const x = -1.35 + (i % 6) * 0.54, z = i < 6 ? -0.28 : 0.28;
        parts.push(part(cyl(0.03, 0.03, 0.3, 4), 0x3f9d34, x, 0.48, z));
        parts.push(part(sph(0.14, 7, 5), cols[i % cols.length], x, 0.66, z));
      }
      g = merge(parts);
      break;
    }
    case 'path': {
      const parts = [];
      for (let i = 0; i < 4; i++) parts.push(part(cyl(0.42, 0.42, 0.06, 8), stone(0xe9dfc6), (i % 2 ? 0.18 : -0.18), 0.075, -1.4 + i * 0.95));
      g = merge(parts);
      break;
    }
    case 'car': case 'police': case 'van': g = carGeometry(type, color); break;
    default: g = merge([part(box(0.5, 0.5, 0.5), 0xff00ff, 0, 0.25, 0)]);
  }
  protoCache.set(key, g);
  return g;
}

// ---- foliage: lumpy leaf-textured blobs, plus a shell of leaf cards for a ragged leafy outline
const TREE_BLOBS = [[0, 2.35, 0, 1.2], [0.6, 3.0, 0.15, 0.9], [-0.6, 2.85, -0.3, 0.82], [0.12, 2.6, 0.75, 0.78], [-0.1, 3.4, -0.1, 0.7]];
const BUSH_BLOBS = [[0, 0.5, 0, 0.66], [0.55, 0.42, 0.1, 0.5], [-0.5, 0.4, -0.1, 0.46]];
const blobRange = (blobs) => [Math.min(...blobs.map((b) => b[1] - b[3])), Math.max(...blobs.map((b) => b[1] + b[3]))];

function canopy(blobs, color, detail, extra) {
  const [y0, y1] = blobRange(blobs);
  const parts = blobs.map(([x, y, z, r], n) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      _s.fromBufferAttribute(p, i);
      const k = 1 + 0.07 * Math.sin(_s.x * 7 / r + n) * Math.sin(_s.y * 6 / r + 1) * Math.cos(_s.z * 7 / r + n * 2);
      const l = _s.length();
      g.attributes.normal.setXYZ(i, _s.x / l, _s.y / l, _s.z / l);
      p.setXYZ(i, _s.x * k, _s.y * k, _s.z * k);
    }
    return shade(part(g, [color, L.LEAF], x, y, z), y0, y1, 0.52, 1.12);
  });
  return merge([...parts, ...extra]);
}

function leafCards(blobs, color, density, size) {
  const rnd = mulberry32(5), pos = [], nor = [], uv = [], col = [];
  const [y0, y1] = blobRange(blobs);
  const n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const base = new THREE.Color(color);
  for (const [x, y, z, r] of blobs) {
    const count = Math.round(density * r * r);
    for (let i = 0; i < count; i++) {
      const v = 1 - 2 * (i + 0.5) / count, a = i * 2.39996 + r * 9, q = Math.sqrt(1 - v * v);
      n.set(Math.cos(a) * q, v, Math.sin(a) * q);
      c.copy(n).multiplyScalar(r * 0.98).add(_s.set(x, y, z));
      if (blobs.some(([X, Y, Z, R]) => (R !== r || X !== x) && c.distanceTo(_s.set(X, Y, Z)) < R * 0.9)) continue; // buried inside another blob
      t.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).addScaledVector(n, 0.45).normalize(); // tilt cards so they stick out
      b.crossVectors(n, t).normalize(); t.crossVectors(b, n).addScaledVector(n, (rnd() - 0.2) * 0.9).normalize();
      const h = size * (0.8 + rnd() * 0.5) * 0.5, k = (0.58 + 0.6 * (c.y - y0) / (y1 - y0)) * (0.88 + rnd() * 0.28);
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        pos.push(c.x + (b.x * su + t.x * sv) * h, c.y + (b.y * su + t.y * sv) * h, c.z + (b.z * su + t.z * sv) * h);
        nor.push(n.x, n.y, n.z); uv.push(su * 0.5 + 0.5, sv * 0.5 + 0.5);
        col.push(base.r * k, base.g * k, base.b * k);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function leafMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(), vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 wp = instanceMatrix[3].xyz; float k = max(0.0, transformed.y - 0.6) * 0.022;
          transformed.xz += k * vec2(sin(uTime * 1.3 + wp.x * 0.4 + transformed.y), cos(uTime * 1.05 + wp.z * 0.4));
          transformed.y += 0.025 * sin(uTime * 3.1 + position.x * 5.0 + position.z * 7.0 + wp.x); }`);
    // light both faces as if they were the outside of the canopy
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  m.customProgramCacheKey = () => 'leaf';
  return m;
}

function carGeometry(type, color) {
  const wheel = (x, z) => part(cyl(0.38, 0.38, 0.3, 12), 0x2d2a3a, x, 0.38, z, 0, 0, Math.PI / 2);
  const hub = (x, z) => part(cyl(0.18, 0.18, 0.32, 8), 0xdfe3ec, x, 0.38, z, 0, 0, Math.PI / 2);
  const wheels = [];
  for (const [x, z] of [[-0.82, 1.15], [0.82, 1.15], [-0.82, -1.15], [0.82, -1.15]]) wheels.push(wheel(x, z), hub(x, z));
  if (type === 'van') {
    return merge([
      ...wheels,
      part(box(1.75, 1.7, 3.0), paintc(0x343a8f), 0, 1.4, -0.45),
      part(box(1.7, 1.0, 1.3), paintc(0x343a8f), 0, 0.95, 1.6),
      part(box(1.5, 0.55, 0.1), glass, 0, 1.35, 2.26, -0.35, 0, 0),
      part(box(1.72, 0.4, 0.9), glass, 0, 1.55, 1.0),
      part(box(1.78, 0.25, 4.2), paintc(0x262a6e), 0, 0.55, 0.15),
      part(box(0.9, 0.7, 0.05), 0xffffff, 0.88, 1.55, -0.4, 0, Math.PI / 2, 0),
      part(box(0.9, 0.7, 0.05), 0xffffff, -0.88, 1.55, -0.4, 0, Math.PI / 2, 0),
      part(box(0.3, 0.2, 0.08), 0xfff2a8, 0.6, 0.9, 2.27), part(box(0.3, 0.2, 0.08), 0xfff2a8, -0.6, 0.9, 2.27),
    ]);
  }
  const body = paintc(type === 'police' ? 0xf4f4f8 : color);
  const lower = paintc(type === 'police' ? 0x5a2a35 : new THREE.Color(color).multiplyScalar(0.8).getHex());
  const parts = [
    ...wheels,
    part(box(1.8, 0.55, 3.7), lower, 0, 0.6, 0),
    part(box(1.8, 0.4, 3.6), body, 0, 1.05, 0),
    part(box(1.55, 0.7, 1.9), body, 0, 1.55, -0.2),
    part(box(1.45, 0.5, 0.06), glass, 0, 1.55, 0.77, -0.25, 0, 0),
    part(box(1.45, 0.45, 0.06), glass, 0, 1.55, -1.16),
    part(box(0.06, 0.45, 1.6), glass, 0.78, 1.55, -0.2),
    part(box(0.06, 0.45, 1.6), glass, -0.78, 1.55, -0.2),
    part(box(0.35, 0.18, 0.08), 0xfff2a8, 0.6, 0.95, 1.85), part(box(0.35, 0.18, 0.08), 0xfff2a8, -0.6, 0.95, 1.85),
    part(box(0.3, 0.15, 0.08), 0xe8414a, 0.62, 0.95, -1.85), part(box(0.3, 0.15, 0.08), 0xe8414a, -0.62, 0.95, -1.85),
  ];
  // bumpers, sills, mirrors, door seams, grille and number plates
  for (const e of [-1, 1]) {
    parts.push(part(box(1.84, 0.16, 0.18), 0x3b3a48, 0, 0.42, e * 1.86), part(box(0.5, 0.16, 0.04), 0xfdfdf5, 0, 0.62, e * 1.87));
    parts.push(part(box(0.2, 0.14, 0.12), body, e * 0.98, 1.38, 0.72), part(box(0.02, 0.5, 0.03), 0x33313f, e * 0.905, 1.0, -0.15), part(box(0.03, 0.05, 0.18), 0xdfe3ec, e * 0.91, 1.12, -0.35));
  }
  parts.push(part(box(0.7, 0.14, 0.04), 0x2d2a3a, 0, 0.93, 1.82));
  if (type === 'police') {
    parts.push(part(cyl(0.22, 0.26, 0.35, 10), 0xe8414a, 0, 2.08, -0.2));
    parts.push(part(box(1.82, 0.2, 1.2), 0x2d2a4a, 0, 1.05, 0.2));
  }
  return merge(parts);
}

// ---------------------------------------------------------------- houses
function buildHouse(h) {
  const hw = HOUSE_W / 2, hd = HOUSE_D / 2, T = WALL_T;
  const wall = h.wallColor;
  const trim = PALETTE.trim;
  const body = [];
  const wallL = [wall, [L.SIDING, L.STUCCO, L.SIDING][h.variant]];
  const roofDarkHex = new THREE.Color(h.roofColor).multiplyScalar(0.72).getHex();
  const W = (g) => body.push(shade(g, 0, 1.3, 0.74));
  // foundation + floor
  body.push(part(box(HOUSE_W + 0.2, 0.32, HOUSE_D + 0.2), [0xb9806a, L.BRICK], 0, 0.16, 0));
  body.push(part(box(HOUSE_W - 2 * T, 0.04, HOUSE_D - 2 * T), wood(PALETTE.wood), 0, 0.33, 0));
  // walls
  W(part(box(HOUSE_W, WALL_H, T), wallL, 0, WALL_H / 2, -hd + T / 2));
  W(part(box(T, WALL_H, HOUSE_D), wallL, -hw + T / 2, WALL_H / 2, 0));
  W(part(box(T, WALL_H, HOUSE_D), wallL, hw - T / 2, WALL_H / 2, 0));
  const fw = hw - DOOR_W / 2;
  W(part(box(fw, WALL_H, T), wallL, -hw + fw / 2, WALL_H / 2, hd - T / 2));
  W(part(box(fw, WALL_H, T), wallL, hw - fw / 2, WALL_H / 2, hd - T / 2));
  body.push(part(box(DOOR_W, WALL_H - 2.5, T), wallL, 0, 2.5 + (WALL_H - 2.5) / 2, hd - T / 2));
  // corner boards, brick skirting and a trim along the wall top
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) body.push(part(box(0.26, WALL_H, 0.26), wood(0xfffaf0), sx * (hw - 0.09), WALL_H / 2, sz * (hd - 0.09)));
  const skirt = [0xb9806a, L.BRICK];
  body.push(part(box(HOUSE_W + 0.1, 0.34, 0.1), skirt, 0, 0.48, -hd - 0.02));
  for (const sx of [-1, 1]) {
    body.push(part(box(0.1, 0.34, HOUSE_D + 0.1), skirt, sx * (hw + 0.02), 0.48, 0));
    body.push(part(box(fw, 0.34, 0.1), skirt, sx * (hw - fw / 2), 0.48, hd + 0.02));
  }
  body.push(part(box(HOUSE_W + 0.1, 0.16, 0.2), wood(0xfff4dc), 0, WALL_H - 0.05, hd));
  // door frame (open doorway), step, mat and lantern
  body.push(part(box(0.22, 2.6, T + 0.16), wood(trim), -DOOR_W / 2 - 0.05, 1.3, hd - T / 2));
  body.push(part(box(0.22, 2.6, T + 0.16), wood(trim), DOOR_W / 2 + 0.05, 1.3, hd - T / 2));
  body.push(part(box(DOOR_W + 0.32, 0.25, T + 0.16), wood(trim), 0, 2.6, hd - T / 2));
  body.push(part(box(2.4, 0.1, 0.9), stone(0xd8d2c2), 0, 0.26, hd + 0.5));
  body.push(part(box(1.5, 0.04, 0.6), [0xe86a5a, L.FABRIC], 0, 0.33, hd + 0.5));
  body.push(part(box(0.1, 0.12, 0.3), 0x3b3a48, -DOOR_W / 2 - 0.4, 2.5, hd + 0.1));
  body.push(part(cyl(0.1, 0.13, 0.26, 6), 0xfff3b0, -DOOR_W / 2 - 0.4, 2.3, hd + 0.2));
  // little shingled canopy over the door
  body.push(part(box(DOOR_W + 0.8, 0.12, 0.95), [h.roofColor, L.SHINGLE], 0, 2.98, hd + 0.4, 0.38, 0, 0));
  for (const sx of [-1, 1]) body.push(part(box(0.1, 0.1, 0.8), wood(trim), sx * (DOOR_W / 2 + 0.2), 2.7, hd + 0.32, -0.65, 0, 0));
  // windows with cross bars, sill and shutters
  const win = (x, y, z, ry, out, box2) => {
    const w = 1.1, hgt = 1.1;
    const c = Math.cos(ry), sn = Math.sin(ry);
    const at = (lx, lz) => [x + lx * c + lz * sn, z - lx * sn + lz * c];
    const add = (g, col, lx, yy, lz = 0) => { const [px, pz] = at(lx, lz); body.push(part(g, col, px, yy, pz, 0, ry, 0)); };
    add(box(w + 0.24, hgt + 0.24, T + 0.12), wood(trim), 0, y);
    add(box(w, hgt, T + 0.16), glass, 0, y);
    add(box(0.07, hgt, T + 0.2), 0xfffaf0, 0, y);
    add(box(w, 0.07, T + 0.2), 0xfffaf0, 0, y + 0.1);
    add(box(w + 0.4, 0.12, T + 0.3), wood(0xffffff), 0, y - hgt / 2 - 0.1);
    for (const e of [-1, 1]) add(box(0.36, hgt + 0.2, 0.08), [roofDarkHex, L.SIDING], e * (w / 2 + 0.32), y, out * (T / 2 + 0.05));
    if (box2) { // flower box
      add(box(w + 0.2, 0.26, 0.32), wood(0xb07a48), 0, y - hgt / 2 - 0.26, out * (T / 2 + 0.2));
      for (let i = 0; i < 5; i++) {
        add(sph(0.15, 7, 5), [0x52b843, L.LEAF], -0.46 + i * 0.23, y - hgt / 2 - 0.08, out * (T / 2 + 0.2));
        add(sph(0.075, 6, 4), [0xff8ad8, 0xffd84a, 0xffffff, 0xff6b6b, 0xb07cff][(i + h.id) % 5], -0.46 + i * 0.23, y - hgt / 2 + 0.05, out * (T / 2 + 0.26));
      }
    }
  };
  win(-hw + fw / 2, 1.75, hd - T / 2, 0, 1, true);
  win(hw - fw / 2, 1.75, hd - T / 2, 0, 1, true);
  win(-hw + T / 2, 1.75, 0, Math.PI / 2, -1);
  win(hw - T / 2, 1.75, 0, Math.PI / 2, 1);
  win(-1.6, 1.75, -hd + T / 2, 0, -1);
  win(1.6, 1.75, -hd + T / 2, 0, -1);
  // furniture (cute interior, no collisions)
  const blanket = [0x7fb7ff, 0xff9ab0, 0xa8e07a][h.variant];
  body.push(part(box(1.6, 0.45, 2.3), [0xf2f2f2, L.FABRIC], -hw + 1.25, 0.55, -hd + 1.6));
  body.push(part(box(1.62, 0.12, 1.6), [blanket, L.FABRIC], -hw + 1.25, 0.82, -hd + 1.95));
  body.push(part(box(1.6, 0.7, 0.18), wood(0xb07a48), -hw + 1.25, 0.7, -hd + 0.5));
  body.push(part(box(0.9, 0.18, 0.5), [0xffffff, L.FABRIC], -hw + 1.25, 0.86, -hd + 0.85));
  body.push(part(cyl(0.6, 0.6, 0.08, 14), wood(0xc98a4b), hw - 1.6, 0.95, -hd + 1.7));
  body.push(part(cyl(0.08, 0.12, 0.6, 8), 0x8a5a3b, hw - 1.6, 0.62, -hd + 1.7));
  body.push(part(cyl(1.2, 1.2, 0.03, 18), [[0xffcf6b, 0x9ad7ff, 0xffa7c4][h.variant], L.FABRIC], 0.4, 0.35, 0.4));
  body.push(part(cyl(0.22, 0.17, 0.4, 8), 0xd9733e, hw - 0.6, 0.55, hd - 0.7));
  body.push(part(sph(0.35, 8, 6), [0x52b843, L.LEAF], hw - 0.6, 0.95, hd - 0.7));
  body.push(part(box(1.8, 0.8, 0.6), [[0x5b7cfa, 0xff7a59, 0x2fa58c][h.variant], L.FABRIC], -hw + 1.4, 0.75, hd - 0.85));

  // ---- roof (separate so it can hide when you're inside) ----
  const roofC = h.roofColor;
  const roofTex = [roofC, L.SHINGLE];
  const roofDark = new THREE.Color(roofC).multiplyScalar(0.82).getHex();
  const roof = [];
  const rise = 2.1, over = 0.55;
  const run = hd + over;
  const ang = Math.atan2(rise + 0.25, run);
  const len = Math.hypot(run, rise + 0.25) + 0.15;
  const midZ = run / 2, midY = WALL_H - 0.25 + (rise + 0.25) / 2 + 0.12;
  roof.push(part(box(HOUSE_W + 0.8, 0.32, len), roofTex, 0, midY, midZ, ang, 0, 0));
  const back = box(HOUSE_W + 0.8, 0.32, len);
  back.rotateY(Math.PI); // so the shingles on the back overlap downhill too
  roof.push(part(back, roofTex, 0, midY, -midZ, -ang, 0, 0));
  // bargeboards, gutters and downpipes
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    roof.push(part(box(0.1, 0.4, len), wood(0xfffaf0), sx * (hw + 0.43), midY - 0.03, sz * midZ, sz * ang, 0, 0));
  }
  for (const sz of [-1, 1]) {
    roof.push(part(cyl(0.11, 0.11, HOUSE_W + 0.8, 7), paintc(0xf4f1ea), 0, WALL_H - 0.18, sz * (run + 0.12), 0, 0, Math.PI / 2));
    roof.push(part(cyl(0.06, 0.06, WALL_H - 0.3, 6), paintc(0xf4f1ea), hw + 0.1, WALL_H / 2 + 0.05, sz * (hd + 0.1)));
  }
  for (let i = 0; i < 12; i++) roof.push(part(cyl(0.2, 0.23, (HOUSE_W + 0.9) / 12 + 0.04, 8), roofDark, -(HOUSE_W + 0.9) / 2 + (i + 0.5) * (HOUSE_W + 0.9) / 12, WALL_H + rise + 0.12, 0, 0, 0, Math.PI / 2));
  // gable infill triangles
  const tri = new THREE.Shape();
  tri.moveTo(-hd, 0); tri.lineTo(hd, 0); tri.lineTo(0, rise - 0.05); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: HOUSE_W - 0.02, bevelEnabled: false });
  gable.rotateY(Math.PI / 2);
  gable.translate(-(HOUSE_W - 0.02) / 2, WALL_H - 0.02, 0);
  roof.push(paint(gable, wallL));
  // round attic windows on the gable ends
  for (const s of [-1, 1]) {
    roof.push(part(cyl(0.42, 0.42, 0.12, 14), trim, s * (hw + 0.02), WALL_H + 0.8, 0, 0, 0, Math.PI / 2));
    roof.push(part(cyl(0.3, 0.3, 0.14, 14), glass, s * (hw + 0.03), WALL_H + 0.8, 0, 0, 0, Math.PI / 2));
  }
  // dormer on the front slope (like the reference)
  if (h.variant !== 1) {
    roof.push(part(box(1.3, 1.0, 1.2), wallL, 0, WALL_H + 0.85, hd - 0.75));
    roof.push(part(box(0.75, 0.6, 0.1), glass, 0, WALL_H + 0.85, hd - 0.12));
    roof.push(part(box(0.95, 0.8, 0.08), trim, 0, WALL_H + 0.85, hd - 0.14));
    roof.push(part(box(0.75, 0.6, 0.12), glass, 0, WALL_H + 0.85, hd - 0.12));
    roof.push(part(box(1.6, 0.18, 1.0), roofTex, -0.45, WALL_H + 1.55, hd - 0.7, 0, 0, 0.6));
    roof.push(part(box(1.6, 0.18, 1.0), roofTex, 0.45, WALL_H + 1.55, hd - 0.7, 0, 0, -0.6));
  }
  if (h.chimney) {
    roof.push(part(box(0.7, 1.9, 0.7), [0xb5654a, L.BRICK], hw - 1.3, WALL_H + 1.75, -1.1));
    roof.push(part(box(0.85, 0.2, 0.85), stone(0xcfc4b4), hw - 1.3, WALL_H + 2.75, -1.1));
    roof.push(part(cyl(0.17, 0.21, 0.4, 9), stone(0xc96f4a), hw - 1.3, WALL_H + 3.0, -1.1));
  }

  const bodyMat = townMaterial();
  const roofMat = townMaterial();
  const bodyMesh = new THREE.Mesh(merge(body), bodyMat);
  const roofMesh = new THREE.Mesh(merge(roof), roofMat);
  for (const m of [bodyMesh, roofMesh]) { m.castShadow = true; m.receiveShadow = true; }
  const group = new THREE.Group();
  group.add(bodyMesh, roofMesh);
  group.position.set(h.x, 0, h.z);
  group.rotation.y = h.rot;
  return { group, bodyMat, roofMat, roofMesh, bodyMesh, opacity: 1, roofOpacity: 1, data: h };
}

// ---------------------------------------------------------------- whole world
export function buildWorld(map) {
  const root = new THREE.Group();
  root.name = 'world';
  const { half, extent, N } = map;

  // ground + roads: one merged mesh together with everything painted on them
  const flat = [];
  const plane = (size, col, y) => { const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2); return part(g, col, 0, y, 0); };
  flat.push(plane(extent + 220, [PALETTE.outerGrass, L.GRASS], -0.03), plane(extent, [PALETTE.road, L.ASPHALT], 0));
  // manhole covers and gutters
  for (const rx of map.roadCenters) for (const rz of map.roadCenters) flat.push(part(cyl(0.45, 0.45, 0.02, 14), paintc(0x55546a), rx + 1.9, 0.012, rz + 2.4), part(cyl(0.33, 0.33, 0.02, 14), [0x6d6b85, L.FABRIC], rx + 1.9, 0.016, rz + 2.4));
  // dashed centre lines between intersections
  for (const rc of map.roadCenters) {
    for (let s = 0; s < N; s++) {
      const a = -half + ROAD + s * (BLOCK + ROAD) + 1.2;
      const b = a + BLOCK - 2.4;
      for (let t = a; t < b - 1; t += 2.6) {
        flat.push(part(box(0.25, 0.02, 1.3), [PALETTE.roadLine, L.ASPHALT], rc, 0.011, t + 0.65));
        flat.push(part(box(1.3, 0.02, 0.25), [PALETTE.roadLine, L.ASPHALT], t + 0.65, 0.011, rc));
      }
    }
  }
  // zebra crossings at a few intersections
  for (let k = 1; k < map.roadCenters.length - 1; k++) {
    const rc = map.roadCenters[k];
    for (let st = -3; st <= 3; st++) {
      flat.push(part(box(0.5, 0.02, 2.0), [0xf3f1fa, L.ASPHALT], rc + st * 0.95, 0.012, -half + ROAD + BLOCK + 1.5 + ((k % 2) ? 0 : (BLOCK + ROAD))));
    }
  }
  const rounded = (w, r) => {
    const s = new THREE.Shape();
    const h2 = w / 2;
    s.moveTo(-h2 + r, -h2);
    s.lineTo(h2 - r, -h2); s.quadraticCurveTo(h2, -h2, h2, -h2 + r);
    s.lineTo(h2, h2 - r); s.quadraticCurveTo(h2, h2, h2 - r, h2);
    s.lineTo(-h2 + r, h2); s.quadraticCurveTo(-h2, h2, -h2, h2 - r);
    s.lineTo(-h2, -h2 + r); s.quadraticCurveTo(-h2, -h2, -h2 + r, -h2);
    return s;
  };
  const slab = (w, r, depth, color, x, z, y0 = 0) => {
    const g = new THREE.ExtrudeGeometry(rounded(w, r), { depth, bevelEnabled: false, curveSegments: 6 });
    g.rotateX(-Math.PI / 2);
    g.translate(x, y0, z);
    return paint(g, color);
  };
  for (const b of map.blocks) {
    flat.push(slab(BLOCK, 3.2, 0.2, [PALETTE.curb, L.STONE], b.cx, b.cz));
    flat.push(slab(BLOCK - 0.36, 3.05, 0.03, [PALETTE.sidewalk, L.SLABS], b.cx, b.cz, 0.18));
    const innerW = BLOCK - SIDEWALK * 2;
    flat.push(slab(innerW + 0.16, 1.68, 0.03, stone(0xd9d2c4), b.cx, b.cz, 0.2)); // edging strip
    flat.push(slab(innerW, 1.6, 0.06, b.type === 'plaza' ? [PALETTE.paving, L.COBBLE] : [PALETTE.grass, L.GRASS], b.cx, b.cz, 0.2));
  }
  const flatMesh = new THREE.Mesh(merge(flat), townMaterial());
  flatMesh.receiveShadow = true;
  root.add(flatMesh);

  // houses
  const houses = map.houses.map((h) => buildHouse(h));
  for (const h of houses) root.add(h.group);

  // fences: merged pickets + rails
  const fence = [];
  const picket = merge([part(box(0.17, 0.75, 0.07), wood(PALETTE.fence), 0, 0.6, 0), part(cyl(0, 0.12, 0.2, 4), PALETTE.fence, 0, 1.07, 0, 0, Math.PI / 4, 0)]);
  for (const f of map.fences) {
    const dx = f.x1 - f.x0, dz = f.z1 - f.z0;
    const len = Math.hypot(dx, dz);
    const ry = Math.atan2(dx, dz);
    const n = Math.max(2, Math.round(len / 0.42));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      fence.push(transformed(picket, f.x0 + dx * t, 0, f.z0 + dz * t, ry + Math.PI / 2));
    }
    for (const y of [0.45, 0.82]) {
      fence.push(part(box(0.06, 0.1, len), wood(0xf1eee2), (f.x0 + f.x1) / 2, y, (f.z0 + f.z1) / 2, 0, ry, 0));
    }
    for (const [px, pz] of [[f.x0, f.z0], [f.x1, f.z1]]) {
      fence.push(part(box(0.24, 1.15, 0.24), wood(PALETTE.fence), px, 0.6, pz));
      fence.push(part(sph(0.15, 8, 6), PALETTE.fence, px, 1.25, pz));
    }
  }
  if (fence.length) {
    const fm = new THREE.Mesh(merge(fence), townMaterial());
    fm.castShadow = true; fm.receiveShadow = true;
    root.add(fm);
  }

  // ---- vegetation (instanced) ----
  const quality = { leaves: [], grass: [] }; // meshes that lower graphics settings switch off
  const inTown = (d) => Math.abs(d.x) < half && Math.abs(d.z) < half;
  const instanced = (items, geo, mat, { cast = true, tint = null } = {}) => {
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((d, i) => {
      _e.set(0, d.rot, 0); _q.setFromEuler(_e);
      const k = d.s || 1;
      _m.compose(new THREE.Vector3(d.x, d.y ?? (isInsideBlocks(map, d.x, d.z) ? 0.2 : 0), d.z), _q, new THREE.Vector3(k, k * (d.sy || 1), k));
      im.setMatrixAt(i, _m);
      if (tint) im.setColorAt(i, tint(d));
    });
    im.castShadow = cast; im.receiveShadow = true;
    im.computeBoundingSphere();
    root.add(im);
    return im;
  };
  const foliageMat = townMaterial({ wind: 0.022 }), cardMat = leafMaterial();
  for (const [type, blobs, density, size] of [['tree', TREE_BLOBS, 44, 0.85], ['bush', BUSH_BLOBS, 60, 0.5]]) {
    const items = map.decor.filter((d) => d.type === type && inTown(d));
    PALETTE.leaf.forEach((color, v) => {
      const sub = items.filter((d) => Math.floor(d.v * PALETTE.leaf.length) === v);
      if (!sub.length) return;
      instanced(sub, proto(type, color), foliageMat);
      const key = `cards:${type}:${v}`;
      if (!protoCache.has(key)) protoCache.set(key, leafCards(blobs, color, density, size));
      quality.leaves.push(instanced(sub, protoCache.get(key), cardMat, { cast: false }));
    });
  }
  // forest ring: simpler trees and pines, one batch per side so the ones behind the camera are skipped
  const ring = map.decor.filter((d) => d.type === 'tree' && !inTown(d));
  const tint = (d) => _c.setScalar(0.78 + ((d.v * 37) % 1) * 0.4);
  for (let side = 0; side < 4; side++) {
    const mine = ring.filter((d) => (Math.abs(d.x) > Math.abs(d.z) ? (d.x > 0 ? 0 : 1) : (d.z > 0 ? 2 : 3)) === side);
    for (const pine of [false, true]) {
      const sub = mine.filter((d) => (d.v < 0.3) === pine);
      if (sub.length) instanced(sub, pine ? proto('pine', 0x3f9a4c) : proto('farTree', 0x55bd42), foliageMat, { cast: false, tint });
    }
  }
  // grass blades and wild flowers, one batch per block
  const grassMat = townMaterial({ wind: 0.35, side: THREE.DoubleSide });
  const rnd = mulberry32(map.seed + 77);
  const paths = map.decor.filter((d) => d.type === 'path' || d.type === 'sandpit' || d.type === 'flowerbed');
  for (const b of map.blocks) {
    if (b.type === 'plaza') continue;
    const near = paths.filter((d) => Math.abs(d.x - b.cx) < BLOCK / 2 && Math.abs(d.z - b.cz) < BLOCK / 2);
    const tufts = [], blooms = [];
    const w = BLOCK - SIDEWALK * 2 - 0.5;
    for (let i = 0; i < 1100; i++) {
      const x = b.cx + (rnd() - 0.5) * w, z = b.cz + (rnd() - 0.5) * w;
      if (!isFree(map, x, z, 0.12) || houseAt(map, x, z) >= 0) continue;
      if (near.some((d) => Math.hypot(d.x - x, d.z - z) < (d.type === 'sandpit' ? 2.75 : 1.5))) continue;
      const d = { x, z, y: 0.25, rot: rnd() * 6.28, s: 0.7 + rnd() * 0.7, v: rnd() };
      (i % 16 ? tufts : blooms).push(d);
    }
    if (tufts.length) quality.grass.push(instanced(tufts, proto('tuft'), grassMat, { cast: false, tint: (d) => _c.setRGB(0.8 + d.v * 0.4, 0.86 + d.v * 0.3, 0.8) }));
    if (blooms.length) quality.grass.push(instanced(blooms, proto('bloom'), grassMat, { cast: false, tint: (d) => _c.set([0xffffff, 0xffe27a, 0xffb3e0, 0xd3b8ff][Math.floor(d.v * 4)]) }));
  }
  for (const m of quality.grass) m.userData.full = m.count;

  // soft contact shadows under everything that stands on the ground
  const blobs = [];
  const blot = (x, z, w, d, rot = 0) => {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.rotateY(rot);
    g.translate(x, isInsideBlocks(map, x, z) ? 0.268 : 0.022, z);
    blobs.push(g);
  };
  const BLOT = { tree: 2.6, bush: 2.2, lamp: 1, hydrant: 1, trash: 1.3, mailbox: 1, flowerpot: 1.2, bench: 2.6, cone: 0.9 };
  for (const d of map.decor) {
    if (BLOT[d.type] && inTown(d)) blot(d.x, d.z, BLOT[d.type] * (d.s || 1), BLOT[d.type] * (d.s || 1));
    else if (['car', 'police', 'van'].includes(d.type)) blot(d.x, d.z, 3, d.type === 'van' ? 6 : 5.4, d.rot);
  }
  for (const h of map.houses) blot(h.x, h.z, HOUSE_W + 3.4, HOUSE_D + 3.4, h.rot);
  const blobMesh = new THREE.Mesh(mergeGeometries(blobs), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  blobMesh.renderOrder = -1;
  root.add(blobMesh);

  const misc = [];
  const special = [];
  for (const d of map.decor) {
    if (d.type === 'tree' || d.type === 'bush') continue;
    const y = isInsideBlocks(map, d.x, d.z) ? 0.2 : 0;
    switch (d.type) {
      case 'pond': special.push(...pond(d)); break;
      case 'fountain': special.push(...fountain(d)); break;
      case 'plazafloor': special.push(...plazaFloor(d)); break;
      case 'slide': special.push(...slide(d)); break;
      case 'swing': special.push(...swing(d)); break;
      case 'sandpit': special.push(part(cyl(2.6, 2.6, 0.08, 16), [0xf2dc9a, L.SAND], d.x, 0.27, d.z)); break;
      default: misc.push(transformed(proto(d.type, d.color), d.x, y, d.z, d.rot || 0));
    }
  }
  if (misc.length) {
    const mm = new THREE.Mesh(merge(misc), townMaterial());
    mm.castShadow = true; mm.receiveShadow = true;
    root.add(mm);
  }
  if (special.length) {
    const sm = new THREE.Mesh(merge(special), townMaterial());
    sm.castShadow = true; sm.receiveShadow = true;
    root.add(sm);
  }
  // water gets its own shiny material
  for (const d of map.decor.filter((q) => q.type === 'pond' || q.type === 'fountain')) {
    const r = d.type === 'pond' ? d.r - 0.3 : d.r - 0.45;
    const water = new THREE.Mesh(new THREE.CircleGeometry(r, 28), waterMaterial());
    water.receiveShadow = true;
    water.rotation.x = -Math.PI / 2;
    water.position.set(d.x, d.type === 'pond' ? 0.3 : 0.75, d.z);
    root.add(water);
  }

  return { root, houses, quality };
}

function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x3fb2e6, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.88 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW; uniform float uTime;')
      .replace('#include <normal_fragment_maps>', `
        vec2 rip = 0.10 * vec2(cos(vW.x * 2.7 + uTime * 1.6 + sin(vW.y * 1.9)), cos(vW.y * 3.1 - uTime * 1.3 + sin(vW.x * 2.3)))
                 + 0.06 * vec2(cos(vW.x * 6.3 - vW.y * 2.0 + uTime * 2.3), cos(vW.y * 5.7 + vW.x * 2.6 + uTime * 2.0));
        normal = normalize(normal + mat3(viewMatrix) * vec3(rip.x, 0.0, rip.y));
        diffuseColor.rgb += 0.35 * smoothstep(0.10, 0.17, rip.x * 0.6 + rip.y * 0.6 + 0.02);`);
  };
  m.customProgramCacheKey = () => 'water';
  return m;
}

function isInsideBlocks(map, x, z) {
  return Math.abs(x) < map.half && Math.abs(z) < map.half && (() => {
    const step = BLOCK + ROAD;
    const lx = x + map.half - ROAD, lz = z + map.half - ROAD;
    const i = Math.floor(lx / step), j = Math.floor(lz / step);
    const ox = lx - i * step, oz = lz - j * step;
    return i >= 0 && j >= 0 && i < map.N && j < map.N && ox >= 0 && oz >= 0 && ox <= BLOCK && oz <= BLOCK;
  })();
}

function pond(d) {
  const parts = [part(cyl(d.r + 0.4, d.r + 0.5, 0.2, 24), stone(0xc9c2b0), d.x, 0.3, d.z)];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    parts.push(part(sph(0.45, 7, 5), stone(i % 2 ? 0xb8b1a0 : 0xd2ccbb), d.x + Math.cos(a) * (d.r + 0.1), 0.38, d.z + Math.sin(a) * (d.r + 0.1), 0, 0, 0, 1, 0.55, 1));
  }
  // lily pads
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4, rr = d.r * 0.55;
    parts.push(part(cyl(0.45, 0.45, 0.04, 10), 0x4caf50, d.x + Math.cos(a) * rr, 0.33, d.z + Math.sin(a) * rr));
  }
  parts.push(part(sph(0.15, 8, 6), 0xff8ad8, d.x + Math.cos(0.4) * d.r * 0.55, 0.42, d.z + Math.sin(0.4) * d.r * 0.55));
  return parts;
}
function fountain(d) {
  return [
    part(cyl(d.r, d.r + 0.15, 0.8, 24), stone(0xd8d2c2), d.x, 0.6, d.z),
    part(cyl(0.35, 0.45, 1.6, 12), stone(0xe8e2d2), d.x, 1.2, d.z),
    part(cyl(1.0, 0.6, 0.25, 16), stone(0xe8e2d2), d.x, 2.0, d.z),
    part(sph(0.4, 10, 8), 0x8fdcff, d.x, 2.35, d.z),
  ];
}
function plazaFloor(d) {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    parts.push(part(cyl(4.5 + i * 1.6, 4.5 + i * 1.6, 0.02, 32, 1), [i % 2 ? 0xe9dcbe : 0xd8c69f, L.COBBLE], d.x, 0.266 - i * 0.0012, d.z));
  }
  return parts.reverse();
}
function slide(d) {
  return [
    part(box(1.3, 0.12, 1.3), paintc(0xffd84a), d.x, 2.0, d.z - 1.0),
    part(box(0.12, 2.0, 0.12), paintc(0xe8414a), d.x - 0.55, 1.0, d.z - 1.55),
    part(box(0.12, 2.0, 0.12), paintc(0xe8414a), d.x + 0.55, 1.0, d.z - 1.55),
    part(box(0.12, 2.0, 0.12), paintc(0xe8414a), d.x - 0.55, 1.0, d.z - 0.45),
    part(box(0.12, 2.0, 0.12), paintc(0xe8414a), d.x + 0.55, 1.0, d.z - 0.45),
    part(box(1.0, 0.1, 2.8), paintc(0x48b9ff), d.x, 1.15, d.z + 1.1, 0.68, 0, 0),
    part(box(0.8, 0.08, 1.6), paintc(0xb07cff), d.x, 1.0, d.z - 2.2, -1.0, 0, 0),
  ];
}
function swing(d) {
  const p = [
    part(box(0.15, 2.6, 0.15), paintc(0x5b7cfa), d.x - 1.6, 1.3, d.z),
    part(box(0.15, 2.6, 0.15), paintc(0x5b7cfa), d.x + 1.6, 1.3, d.z),
    part(box(3.4, 0.15, 0.15), paintc(0x5b7cfa), d.x, 2.6, d.z),
  ];
  for (const s of [-0.7, 0.7]) {
    p.push(part(box(0.04, 1.8, 0.04), 0xdddddd, d.x + s - 0.25, 1.7, d.z));
    p.push(part(box(0.04, 1.8, 0.04), 0xdddddd, d.x + s + 0.25, 1.7, d.z));
    p.push(part(box(0.65, 0.08, 0.35), wood(0xff7a59), d.x + s, 0.8, d.z));
  }
  return p;
}

// Fade houses that the local player is inside / that block the camera
export function updateHouseFading(houses, insideId, camPos, target, dt) {
  const k = Math.min(1, dt * 8);
  for (const h of houses) {
    let bodyT = 1, roofT = 1;
    if (h.data.id === insideId) { bodyT = 0.28; roofT = 0; } else if (segmentHitsBox(camPos, target, h.data.outer)) { bodyT = 0.4; roofT = 0.25; }
    h.opacity += (bodyT - h.opacity) * k;
    h.roofOpacity += (roofT - h.roofOpacity) * k;
    applyOpacity(h.bodyMat, h.opacity);
    applyOpacity(h.roofMat, h.roofOpacity);
    h.roofMesh.visible = h.roofOpacity > 0.03;
  }
}

// Graphics quality: leaf cards and grass are pure decoration, so they can go first
export function setWorldQuality(world, { leaves, grass }) {
  for (const m of world.quality.leaves) m.visible = leaves;
  for (const m of world.quality.grass) { m.count = Math.round(m.userData.full * grass); m.visible = m.count > 0; }
}

function applyOpacity(mat, o) {
  const transparent = o < 0.99;
  if (mat.transparent !== transparent) {
    mat.transparent = transparent;
    mat.depthWrite = !transparent;
    mat.needsUpdate = true;
  }
  mat.opacity = transparent ? o : 1;
}

function segmentHitsBox(a, b, box) {
  // 2D test of the camera->player segment against the house footprint (slightly expanded),
  // only counting it when the segment passes low enough to actually be blocked.
  const pad = 0.6;
  const minX = box.minX - pad, maxX = box.maxX + pad, minZ = box.minZ - pad, maxZ = box.maxZ + pad;
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dz = b.z - a.z;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (!clip(-dx, a.x - minX) || !clip(dx, maxX - a.x) || !clip(-dz, a.z - minZ) || !clip(dz, maxZ - a.z)) return false;
  const yAt = a.y + (b.y - a.y) * t1; // height where the ray leaves the house footprint
  return yAt < WALL_H + 2.4;
}
