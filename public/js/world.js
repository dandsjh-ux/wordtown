// Word Chase - builds the 3D neighbourhood from the shared map description
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BLOCK, ROAD, SIDEWALK, WALL_T, WALL_H, DOOR_W, HOUSE_W, HOUSE_D,
} from '/shared/map.js';

export const PALETTE = {
  road: 0x5e5b7a,
  roadLine: 0xe9e7f5,
  sidewalk: 0xb9c4da,
  curb: 0xa4afc8,
  grass: 0x79cf55,
  grassDark: 0x62bb45,
  outerGrass: 0x6fc24d,
  trunk: 0x8a5a3b,
  leaf: [0x5ccb46, 0x4dbb3d, 0x6bd34f, 0x43ad38],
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

// Bake a solid vertex colour into a (non-indexed) geometry
export function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  _c.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

// Create a positioned, rotated, scaled & coloured geometry part
export function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _m.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
  geo.applyMatrix4(_m);
  return paint(geo, color);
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

export const vcMaterial = (opts = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...opts });

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s);
const sph = (r, ws = 12, hs = 9) => new THREE.SphereGeometry(r, ws, hs);

// ---------------------------------------------------------------- prop prototypes
const protoCache = new Map();
function proto(type, color) {
  const key = `${type}:${color ?? ''}`;
  if (protoCache.has(key)) return protoCache.get(key);
  let g;
  switch (type) {
    case 'tree': g = merge([
      part(cyl(0.2, 0.28, 1.5, 8), PALETTE.trunk, 0, 0.75, 0),
      part(sph(1.25, 12, 9), color, 0, 2.25, 0),
      part(sph(0.95, 11, 8), color, 0.55, 2.95, 0.15),
      part(sph(0.85, 11, 8), color, -0.55, 2.75, -0.3),
      part(sph(0.8, 10, 8), color, 0.1, 2.6, 0.75),
    ]); break;
    case 'bush': g = merge([
      part(sph(0.7, 10, 8), color, 0, 0.55, 0),
      part(sph(0.55, 10, 8), color, 0.55, 0.45, 0.1),
      part(sph(0.5, 10, 8), color, -0.5, 0.42, -0.1),
    ]); break;
    case 'lamp': g = merge([
      part(cyl(0.16, 0.2, 0.3, 10), 0x8e9ab5, 0, 0.15, 0),
      part(cyl(0.08, 0.1, 4.2, 8), 0xe6edf6, 0, 2.2, 0),
      part(box(0.12, 0.12, 1.1), 0xe6edf6, 0, 4.25, 0.5),
      part(box(0.45, 0.22, 0.7), 0xe6edf6, 0, 4.2, 1.0),
      part(box(0.38, 0.06, 0.6), 0xfff4b8, 0, 4.07, 1.0),
    ]); break;
    case 'hydrant': g = merge([
      part(cyl(0.2, 0.24, 0.65, 10), 0xe63946, 0, 0.33, 0),
      part(sph(0.21, 10, 6), 0xe63946, 0, 0.66, 0),
      part(cyl(0.08, 0.08, 0.6, 8), 0xc92a3a, 0, 0.42, 0, 0, 0, Math.PI / 2),
      part(cyl(0.27, 0.27, 0.08, 10), 0xc92a3a, 0, 0.06, 0),
    ]); break;
    case 'trash': g = merge([
      part(cyl(0.33, 0.28, 0.85, 12), 0xb6c2d2, 0, 0.43, 0),
      part(cyl(0.37, 0.37, 0.08, 12), 0x8d9bb0, 0, 0.88, 0),
      part(box(0.2, 0.06, 0.06), 0x8d9bb0, 0, 0.95, 0),
    ]); break;
    case 'mailbox': g = merge([
      part(box(0.12, 1.0, 0.12), 0xf7f3e8, 0, 0.5, 0),
      part(box(0.42, 0.36, 0.62), color, 0, 1.1, 0),
      part(cyl(0.21, 0.21, 0.62, 12, 1), color, 0, 1.28, 0, Math.PI / 2, 0, 0),
      part(box(0.04, 0.3, 0.06), 0xffd84a, 0.24, 1.35, -0.15),
    ]); break;
    case 'flowerpot': g = merge([
      part(cyl(0.34, 0.25, 0.45, 10), 0xd9733e, 0, 0.23, 0),
      part(cyl(0.38, 0.38, 0.1, 10), 0xe88651, 0, 0.45, 0),
      part(sph(0.33, 9, 7), 0x52b843, 0, 0.62, 0),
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
        part(box(0.1, 1.0, 0.5), 0x8a5a3b, -0.95, 0.5, 0, 0.2, 0, 0),
        part(box(0.1, 1.0, 0.5), 0x8a5a3b, 0.95, 0.5, 0, 0.2, 0, 0),
        part(sph(0.1, 8, 6), 0xffc23a, -0.95, 1.08, 0),
        part(sph(0.1, 8, 6), 0xffc23a, 0.95, 1.08, 0),
      ];
      for (let i = 0; i < 6; i++) parts.push(part(box(0.38, 0.32, 0.1), i % 2 ? 0xffffff : 0xe8414a, -0.95 + 0.19 + i * 0.38, 0.75, 0.06));
      g = merge(parts);
      break;
    }
    case 'bench': g = merge([
      part(box(2.0, 0.1, 0.6), 0xc98a4b, 0, 0.5, 0),
      part(box(2.0, 0.45, 0.1), 0xc98a4b, 0, 0.82, -0.28),
      part(box(0.1, 0.5, 0.55), 0x5a5f78, -0.85, 0.25, 0),
      part(box(0.1, 0.5, 0.55), 0x5a5f78, 0.85, 0.25, 0),
    ]); break;
    case 'flowerbed': {
      const parts = [part(box(3.4, 0.3, 1.4), 0x8a5a3b, 0, 0.15, 0), part(box(3.2, 0.1, 1.2), 0x6b4a2e, 0, 0.31, 0)];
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
      for (let i = 0; i < 4; i++) parts.push(part(cyl(0.42, 0.42, 0.06, 8), 0xe9dfc6, (i % 2 ? 0.18 : -0.18), 0.075, -1.4 + i * 0.95));
      g = merge(parts);
      break;
    }
    case 'car': case 'police': case 'van': g = carGeometry(type, color); break;
    default: g = merge([part(box(0.5, 0.5, 0.5), 0xff00ff, 0, 0.25, 0)]);
  }
  protoCache.set(key, g);
  return g;
}

function carGeometry(type, color) {
  const wheel = (x, z) => part(cyl(0.38, 0.38, 0.3, 12), 0x2d2a3a, x, 0.38, z, 0, 0, Math.PI / 2);
  const hub = (x, z) => part(cyl(0.18, 0.18, 0.32, 8), 0xdfe3ec, x, 0.38, z, 0, 0, Math.PI / 2);
  const wheels = [];
  for (const [x, z] of [[-0.82, 1.15], [0.82, 1.15], [-0.82, -1.15], [0.82, -1.15]]) wheels.push(wheel(x, z), hub(x, z));
  if (type === 'van') {
    return merge([
      ...wheels,
      part(box(1.75, 1.7, 3.0), 0x343a8f, 0, 1.4, -0.45),
      part(box(1.7, 1.0, 1.3), 0x343a8f, 0, 0.95, 1.6),
      part(box(1.5, 0.55, 0.1), PALETTE.glass, 0, 1.35, 2.26, -0.35, 0, 0),
      part(box(1.72, 0.4, 0.9), PALETTE.glass, 0, 1.55, 1.0),
      part(box(1.78, 0.25, 4.2), 0x262a6e, 0, 0.55, 0.15),
      part(box(0.9, 0.7, 0.05), 0xffffff, 0.88, 1.55, -0.4, 0, Math.PI / 2, 0),
      part(box(0.9, 0.7, 0.05), 0xffffff, -0.88, 1.55, -0.4, 0, Math.PI / 2, 0),
      part(box(0.3, 0.2, 0.08), 0xfff2a8, 0.6, 0.9, 2.27), part(box(0.3, 0.2, 0.08), 0xfff2a8, -0.6, 0.9, 2.27),
    ]);
  }
  const body = type === 'police' ? 0xf4f4f8 : color;
  const lower = type === 'police' ? 0x5a2a35 : new THREE.Color(color).multiplyScalar(0.8).getHex();
  const parts = [
    ...wheels,
    part(box(1.8, 0.55, 3.7), lower, 0, 0.6, 0),
    part(box(1.8, 0.4, 3.6), body, 0, 1.05, 0),
    part(box(1.55, 0.7, 1.9), body, 0, 1.55, -0.2),
    part(box(1.45, 0.5, 0.06), PALETTE.glass, 0, 1.55, 0.77, -0.25, 0, 0),
    part(box(1.45, 0.45, 0.06), PALETTE.glass, 0, 1.55, -1.16),
    part(box(0.06, 0.45, 1.6), PALETTE.glass, 0.78, 1.55, -0.2),
    part(box(0.06, 0.45, 1.6), PALETTE.glass, -0.78, 1.55, -0.2),
    part(box(0.35, 0.18, 0.08), 0xfff2a8, 0.6, 0.95, 1.85), part(box(0.35, 0.18, 0.08), 0xfff2a8, -0.6, 0.95, 1.85),
    part(box(0.3, 0.15, 0.08), 0xe8414a, 0.62, 0.95, -1.85), part(box(0.3, 0.15, 0.08), 0xe8414a, -0.62, 0.95, -1.85),
  ];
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
  // foundation + floor
  body.push(part(box(HOUSE_W + 0.2, 0.32, HOUSE_D + 0.2), 0xcbb98f, 0, 0.16, 0));
  body.push(part(box(HOUSE_W - 2 * T, 0.04, HOUSE_D - 2 * T), PALETTE.wood, 0, 0.33, 0));
  // floorboards
  for (let i = -3; i <= 3; i++) body.push(part(box(0.03, 0.045, HOUSE_D - 2 * T), 0xc28a52, i * 0.95, 0.335, 0));
  // walls
  body.push(part(box(HOUSE_W, WALL_H, T), wall, 0, WALL_H / 2, -hd + T / 2));
  body.push(part(box(T, WALL_H, HOUSE_D), wall, -hw + T / 2, WALL_H / 2, 0));
  body.push(part(box(T, WALL_H, HOUSE_D), wall, hw - T / 2, WALL_H / 2, 0));
  const fw = hw - DOOR_W / 2;
  body.push(part(box(fw, WALL_H, T), wall, -hw + fw / 2, WALL_H / 2, hd - T / 2));
  body.push(part(box(fw, WALL_H, T), wall, hw - fw / 2, WALL_H / 2, hd - T / 2));
  body.push(part(box(DOOR_W, WALL_H - 2.5, T), wall, 0, 2.5 + (WALL_H - 2.5) / 2, hd - T / 2));
  // wall top trim
  body.push(part(box(HOUSE_W + 0.1, 0.16, 0.2), 0xe9d6ac, 0, WALL_H - 0.05, hd));
  // door frame (open doorway) + arch + mat + light
  body.push(part(box(0.22, 2.6, T + 0.16), trim, -DOOR_W / 2 - 0.05, 1.3, hd - T / 2));
  body.push(part(box(0.22, 2.6, T + 0.16), trim, DOOR_W / 2 + 0.05, 1.3, hd - T / 2));
  body.push(part(box(DOOR_W + 0.32, 0.25, T + 0.16), trim, 0, 2.6, hd - T / 2));
  body.push(part(box(1.8, 0.04, 0.9), 0xe86a5a, 0, 0.3, hd + 0.6));
  body.push(part(box(0.25, 0.25, 0.15), 0xfff3b0, -DOOR_W / 2 - 0.45, 2.3, hd + 0.08));
  // windows
  const win = (x, y, z, ry, w = 1.15, hgt = 1.1) => {
    body.push(part(box(w + 0.24, hgt + 0.24, T + 0.12), trim, x, y, z, 0, ry, 0));
    body.push(part(box(w, hgt, T + 0.16), PALETTE.glass, x, y, z, 0, ry, 0));
    body.push(part(box(0.08, hgt, T + 0.2), 0xfffaf0, x, y, z, 0, ry, 0));
    body.push(part(box(w + 0.4, 0.12, T + 0.3), 0xffffff, x, y - hgt / 2 - 0.1, z, 0, ry, 0));
  };
  win(-hw + fw / 2, 1.75, hd - T / 2, 0);
  win(hw - fw / 2, 1.75, hd - T / 2, 0);
  win(-hw + T / 2, 1.75, 0, Math.PI / 2);
  win(hw - T / 2, 1.75, 0, Math.PI / 2);
  win(-1.6, 1.75, -hd + T / 2, 0);
  win(1.6, 1.75, -hd + T / 2, 0);
  // furniture (cute interior, no collisions)
  const blanket = [0x7fb7ff, 0xff9ab0, 0xa8e07a][h.variant];
  body.push(part(box(1.6, 0.45, 2.3), 0xf2f2f2, -hw + 1.25, 0.55, -hd + 1.6));
  body.push(part(box(1.62, 0.12, 1.6), blanket, -hw + 1.25, 0.82, -hd + 1.95));
  body.push(part(box(1.6, 0.7, 0.18), 0xb07a48, -hw + 1.25, 0.7, -hd + 0.5));
  body.push(part(box(0.9, 0.18, 0.5), 0xffffff, -hw + 1.25, 0.86, -hd + 0.85));
  body.push(part(cyl(0.6, 0.6, 0.08, 14), 0xc98a4b, hw - 1.6, 0.95, -hd + 1.7));
  body.push(part(cyl(0.08, 0.12, 0.6, 8), 0x8a5a3b, hw - 1.6, 0.62, -hd + 1.7));
  body.push(part(cyl(1.2, 1.2, 0.03, 18), [0xffcf6b, 0x9ad7ff, 0xffa7c4][h.variant], 0.4, 0.35, 0.4));
  body.push(part(cyl(0.22, 0.17, 0.4, 8), 0xd9733e, hw - 0.6, 0.55, hd - 0.7));
  body.push(part(sph(0.35, 8, 6), 0x52b843, hw - 0.6, 0.95, hd - 0.7));
  body.push(part(box(1.8, 0.8, 0.6), [0x5b7cfa, 0xff7a59, 0x2fa58c][h.variant], -hw + 1.4, 0.75, hd - 0.85));

  // ---- roof (separate so it can hide when you're inside) ----
  const roofC = h.roofColor;
  const roofDark = new THREE.Color(roofC).multiplyScalar(0.82).getHex();
  const roof = [];
  const rise = 2.1, over = 0.55;
  const run = hd + over;
  const ang = Math.atan2(rise + 0.25, run);
  const len = Math.hypot(run, rise + 0.25) + 0.15;
  const midZ = run / 2, midY = WALL_H - 0.25 + (rise + 0.25) / 2 + 0.12;
  roof.push(part(box(HOUSE_W + 0.8, 0.32, len), roofC, 0, midY, midZ, ang, 0, 0));
  roof.push(part(box(HOUSE_W + 0.8, 0.32, len), roofC, 0, midY, -midZ, -ang, 0, 0));
  roof.push(part(box(HOUSE_W + 0.95, 0.26, 0.5), roofDark, 0, WALL_H + rise + 0.14, 0));
  // gable infill triangles
  const tri = new THREE.Shape();
  tri.moveTo(-hd, 0); tri.lineTo(hd, 0); tri.lineTo(0, rise - 0.05); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: HOUSE_W - 0.02, bevelEnabled: false });
  gable.rotateY(Math.PI / 2);
  gable.translate(-(HOUSE_W - 0.02) / 2, WALL_H - 0.02, 0);
  roof.push(paint(gable, wall));
  // round attic windows on the gable ends
  for (const s of [-1, 1]) {
    roof.push(part(cyl(0.42, 0.42, 0.12, 14), trim, s * (hw + 0.02), WALL_H + 0.8, 0, 0, 0, Math.PI / 2));
    roof.push(part(cyl(0.3, 0.3, 0.14, 14), PALETTE.glass, s * (hw + 0.03), WALL_H + 0.8, 0, 0, 0, Math.PI / 2));
  }
  // dormer on the front slope (like the reference)
  if (h.variant !== 1) {
    roof.push(part(box(1.3, 1.0, 1.2), wall, 0, WALL_H + 0.85, hd - 0.75));
    roof.push(part(box(0.75, 0.6, 0.1), PALETTE.glass, 0, WALL_H + 0.85, hd - 0.12));
    roof.push(part(box(0.95, 0.8, 0.08), trim, 0, WALL_H + 0.85, hd - 0.14));
    roof.push(part(box(0.75, 0.6, 0.12), PALETTE.glass, 0, WALL_H + 0.85, hd - 0.12));
    roof.push(part(box(1.6, 0.18, 1.0), roofC, -0.45, WALL_H + 1.55, hd - 0.7, 0, 0, 0.6));
    roof.push(part(box(1.6, 0.18, 1.0), roofC, 0.45, WALL_H + 1.55, hd - 0.7, 0, 0, -0.6));
  }
  if (h.chimney) {
    roof.push(part(box(0.7, 1.9, 0.7), 0xb5654a, hw - 1.3, WALL_H + 1.75, -1.1));
    roof.push(part(box(0.85, 0.2, 0.85), 0x9a4f38, hw - 1.3, WALL_H + 2.75, -1.1));
  }

  const bodyMat = vcMaterial();
  const roofMat = vcMaterial();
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

  // ground + roads
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(extent + 220, extent + 220), new THREE.MeshStandardMaterial({ color: PALETTE.outerGrass, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.03;
  grass.receiveShadow = true;
  root.add(grass);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(extent, extent), new THREE.MeshStandardMaterial({ color: PALETTE.road, roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  root.add(road);

  const flat = [];
  // dashed centre lines between intersections
  for (const rc of map.roadCenters) {
    for (let s = 0; s < N; s++) {
      const a = -half + ROAD + s * (BLOCK + ROAD) + 1.2;
      const b = a + BLOCK - 2.4;
      for (let t = a; t < b - 1; t += 2.6) {
        flat.push(part(box(0.25, 0.02, 1.3), PALETTE.roadLine, rc, 0.011, t + 0.65));
        flat.push(part(box(1.3, 0.02, 0.25), PALETTE.roadLine, t + 0.65, 0.011, rc));
      }
    }
  }
  // zebra crossings at a few intersections
  for (let k = 1; k < map.roadCenters.length - 1; k++) {
    const rc = map.roadCenters[k];
    for (let st = -3; st <= 3; st++) {
      flat.push(part(box(0.5, 0.02, 2.0), 0xf3f1fa, rc + st * 0.95, 0.012, -half + ROAD + BLOCK + 1.5 + ((k % 2) ? 0 : (BLOCK + ROAD))));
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
    flat.push(slab(BLOCK, 3.2, 0.2, PALETTE.sidewalk, b.cx, b.cz));
    // sidewalk tile joints
    for (let t = -BLOCK / 2 + 2; t < BLOCK / 2 - 1; t += 2) {
      for (const s of [-1, 1]) {
        flat.push(part(box(0.06, 0.02, SIDEWALK - 0.2), PALETTE.curb, b.cx + t, 0.205, b.cz + s * (BLOCK / 2 - 1)));
        flat.push(part(box(SIDEWALK - 0.2, 0.02, 0.06), PALETTE.curb, b.cx + s * (BLOCK / 2 - 1), 0.205, b.cz + t));
      }
    }
    const innerW = BLOCK - SIDEWALK * 2;
    const topColor = b.type === 'plaza' ? PALETTE.paving : PALETTE.grass;
    flat.push(slab(innerW, 1.6, 0.06, topColor, b.cx, b.cz, 0.2));
    if (b.type !== 'plaza') {
      // a few darker grass tufts for texture
      for (let t = 0; t < 10; t++) {
        const x = b.cx + (Math.sin(b.i * 31 + t * 7.3) * 0.5) * (innerW - 2);
        const z = b.cz + (Math.cos(b.j * 17 + t * 3.1) * 0.5) * (innerW - 2);
        flat.push(part(cyl(0.6, 0.6, 0.02, 7), PALETTE.grassDark, x, 0.265, z));
      }
    }
  }
  const flatMesh = new THREE.Mesh(merge(flat), vcMaterial({ roughness: 0.95 }));
  flatMesh.receiveShadow = true;
  root.add(flatMesh);

  // houses
  const houses = map.houses.map((h) => buildHouse(h));
  for (const h of houses) root.add(h.group);

  // fences: merged pickets + rails
  const fence = [];
  const picket = merge([part(box(0.17, 0.75, 0.07), PALETTE.fence, 0, 0.6, 0), part(cyl(0, 0.12, 0.2, 4), PALETTE.fence, 0, 1.07, 0, 0, Math.PI / 4, 0)]);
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
      fence.push(part(box(0.06, 0.1, len), 0xf1eee2, (f.x0 + f.x1) / 2, y, (f.z0 + f.z1) / 2, 0, ry, 0));
    }
    for (const [px, pz] of [[f.x0, f.z0], [f.x1, f.z1]]) {
      fence.push(part(box(0.24, 1.15, 0.24), PALETTE.fence, px, 0.6, pz));
      fence.push(part(sph(0.15, 8, 6), PALETTE.fence, px, 1.25, pz));
    }
  }
  if (fence.length) {
    const fm = new THREE.Mesh(merge(fence), vcMaterial());
    fm.castShadow = true; fm.receiveShadow = true;
    root.add(fm);
  }

  // decor: trees + bushes instanced, everything else merged by type
  const trees = map.decor.filter((d) => d.type === 'tree');
  const bushes = map.decor.filter((d) => d.type === 'bush');
  const instanced = (items, type) => {
    if (!items.length) return;
    for (let v = 0; v < PALETTE.leaf.length; v++) {
      const sub = items.filter((d) => Math.floor(d.v * PALETTE.leaf.length) === v);
      if (!sub.length) continue;
      const geo = proto(type, PALETTE.leaf[v]);
      const im = new THREE.InstancedMesh(geo, vcMaterial(), sub.length);
      sub.forEach((d, i) => {
        _e.set(0, d.rot, 0); _q.setFromEuler(_e);
        const s = d.s || 1;
        _m.compose(new THREE.Vector3(d.x, d.type === 'tree' && isInsideBlocks(map, d.x, d.z) ? 0.2 : 0, d.z), _q, new THREE.Vector3(s, s, s));
        im.setMatrixAt(i, _m);
      });
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      root.add(im);
    }
  };
  instanced(trees, 'tree');
  instanced(bushes, 'bush');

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
      case 'sandpit': special.push(part(cyl(2.6, 2.6, 0.08, 16), 0xf2dc9a, d.x, 0.27, d.z)); break;
      default: misc.push(transformed(proto(d.type, d.color), d.x, y, d.z, d.rot || 0));
    }
  }
  if (misc.length) {
    const mm = new THREE.Mesh(merge(misc), vcMaterial());
    mm.castShadow = true; mm.receiveShadow = true;
    root.add(mm);
  }
  if (special.length) {
    const sm = new THREE.Mesh(merge(special), vcMaterial({ roughness: 0.6 }));
    sm.castShadow = true; sm.receiveShadow = true;
    root.add(sm);
  }
  // water gets its own shiny material
  for (const d of map.decor.filter((q) => q.type === 'pond' || q.type === 'fountain')) {
    const r = d.type === 'pond' ? d.r - 0.3 : d.r - 0.45;
    const water = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshStandardMaterial({ color: 0x5cc6f2, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.9 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(d.x, d.type === 'pond' ? 0.3 : 0.75, d.z);
    root.add(water);
  }

  return { root, houses };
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
  const parts = [part(cyl(d.r + 0.4, d.r + 0.5, 0.2, 24), 0xc9c2b0, d.x, 0.3, d.z)];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    parts.push(part(sph(0.45, 7, 5), i % 2 ? 0xb8b1a0 : 0xd2ccbb, d.x + Math.cos(a) * (d.r + 0.1), 0.38, d.z + Math.sin(a) * (d.r + 0.1), 0, 0, 0, 1, 0.55, 1));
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
    part(cyl(d.r, d.r + 0.15, 0.8, 24), 0xd8d2c2, d.x, 0.6, d.z),
    part(cyl(0.35, 0.45, 1.6, 12), 0xe8e2d2, d.x, 1.2, d.z),
    part(cyl(1.0, 0.6, 0.25, 16), 0xe8e2d2, d.x, 2.0, d.z),
    part(sph(0.4, 10, 8), 0x8fdcff, d.x, 2.35, d.z),
  ];
}
function plazaFloor(d) {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    parts.push(part(cyl(4.5 + i * 1.6, 4.5 + i * 1.6, 0.02, 32, 1), i % 2 ? 0xe2d3b2 : 0xd8c69f, d.x, 0.266 - i * 0.0012, d.z));
  }
  return parts.reverse();
}
function slide(d) {
  return [
    part(box(1.3, 0.12, 1.3), 0xffd84a, d.x, 2.0, d.z - 1.0),
    part(box(0.12, 2.0, 0.12), 0xe8414a, d.x - 0.55, 1.0, d.z - 1.55),
    part(box(0.12, 2.0, 0.12), 0xe8414a, d.x + 0.55, 1.0, d.z - 1.55),
    part(box(0.12, 2.0, 0.12), 0xe8414a, d.x - 0.55, 1.0, d.z - 0.45),
    part(box(0.12, 2.0, 0.12), 0xe8414a, d.x + 0.55, 1.0, d.z - 0.45),
    part(box(1.0, 0.1, 2.8), 0x48b9ff, d.x, 1.15, d.z + 1.1, 0.68, 0, 0),
    part(box(0.8, 0.08, 1.6), 0xb07cff, d.x, 1.0, d.z - 2.2, -1.0, 0, 0),
  ];
}
function swing(d) {
  const p = [
    part(box(0.15, 2.6, 0.15), 0x5b7cfa, d.x - 1.6, 1.3, d.z),
    part(box(0.15, 2.6, 0.15), 0x5b7cfa, d.x + 1.6, 1.3, d.z),
    part(box(3.4, 0.15, 0.15), 0x5b7cfa, d.x, 2.6, d.z),
  ];
  for (const s of [-0.7, 0.7]) {
    p.push(part(box(0.04, 1.8, 0.04), 0xdddddd, d.x + s - 0.25, 1.7, d.z));
    p.push(part(box(0.04, 1.8, 0.04), 0xdddddd, d.x + s + 0.25, 1.7, d.z));
    p.push(part(box(0.65, 0.08, 0.35), 0xff7a59, d.x + s, 0.8, d.z));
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
