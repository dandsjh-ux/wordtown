// Word Chase - shared neighbourhood map generator + collision helpers.
// This module is imported by BOTH the Node server and the browser client so
// that both sides agree on where walls, houses and obstacles are.

export const MAP_SIZES = { tiny: 2, small: 3, medium: 4, large: 5 };
export const BLOCK = 26;        // size of a city block (incl. sidewalk)
export const ROAD = 9;          // road width
export const SIDEWALK = 2;      // sidewalk ring width inside a block
export const WALL_T = 0.35;     // house wall thickness
export const WALL_H = 3.4;      // house wall height
export const DOOR_W = 2.6;      // doorway width
export const HOUSE_W = 7.4;     // house width (along the front)
export const HOUSE_D = 6.4;     // house depth
export const PLAYER_R = 0.55;   // player collision radius
export const ROOF_COLORS = [0xe8414a, 0x4a6ee0, 0x2fa58c, 0xf5962a, 0xe8414a, 0x8a5be0];
export const WALL_COLORS = [0xf8e7c0, 0xfbeed3, 0xf3dfb4, 0xfff1dc];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Rotate a local point by a multiple of 90 degrees (three.js rotation.y convention)
function rot(lx, lz, theta) {
  const c = Math.round(Math.cos(theta));
  const s = Math.round(Math.sin(theta));
  return [lx * c + lz * s, -lx * s + lz * c];
}

function localBoxToWorld(cx, cz, theta, x0, x1, z0, z1) {
  const a = rot(x0, z0, theta);
  const b = rot(x1, z1, theta);
  return {
    minX: cx + Math.min(a[0], b[0]),
    maxX: cx + Math.max(a[0], b[0]),
    minZ: cz + Math.min(a[1], b[1]),
    maxZ: cz + Math.max(a[1], b[1]),
  };
}

export function generateMap(size = 'medium', seed = 1) {
  const rng = mulberry32(seed);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const N = MAP_SIZES[size] || 4;
  const extent = N * BLOCK + (N + 1) * ROAD;
  const half = extent / 2;
  const map = {
    size, seed, N, extent, half,
    roadCenters: [],
    blocks: [],
    houses: [],
    boxes: [],     // AABB colliders {minX,maxX,minZ,maxZ}
    circles: [],   // circle colliders {x,z,r}
    decor: [],     // purely visual items {type,x,z,rot,...}
    fences: [],    // fence segments {x0,z0,x1,z1}
  };

  for (let k = 0; k <= N; k++) map.roadCenters.push(-half + ROAD / 2 + k * (BLOCK + ROAD));

  // ---- choose block types ----
  const types = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) types.push('houses');
  const mid = Math.floor(N / 2);
  const parkIdx = (N % 2 === 1) ? mid * N + mid : (mid - 1) * N + (mid - 1) + (rng() < 0.5 ? 0 : N + 1);
  types[parkIdx] = 'park';
  if (N >= 3) {
    let plazaIdx;
    do { plazaIdx = Math.floor(rng() * N * N); } while (plazaIdx === parkIdx);
    types[plazaIdx] = 'plaza';
  }
  if (N >= 5) {
    let pg;
    do { pg = Math.floor(rng() * N * N); } while (types[pg] !== 'houses');
    types[pg] = 'playground';
  }

  const addTree = (x, z, s = 1, collide = true) => {
    map.decor.push({ type: 'tree', x, z, s, rot: rng() * Math.PI * 2, v: rng() });
    if (collide) map.circles.push({ x, z, r: 0.75 * s });
  };
  const addBush = (x, z, s = 1) => map.decor.push({ type: 'bush', x, z, s, rot: rng() * 6.28, v: rng() });

  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const type = types[i * N + j];
      const x0 = -half + ROAD + i * (BLOCK + ROAD);
      const z0 = -half + ROAD + j * (BLOCK + ROAD);
      const cx = x0 + BLOCK / 2;
      const cz = z0 + BLOCK / 2;
      const block = { i, j, type, cx, cz, x0, z0, size: BLOCK };
      map.blocks.push(block);

      // lamp posts on the block corners (sidewalk)
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const lx = cx + sx * (BLOCK / 2 - 1.0);
        const lz = cz + sz * (BLOCK / 2 - 1.0);
        if (rng() < 0.75) {
          map.decor.push({ type: 'lamp', x: lx, z: lz, rot: Math.atan2(-sx, -sz) });
          map.circles.push({ x: lx, z: lz, r: 0.25 });
        }
      }
      // hydrants / trash cans on the sidewalk
      if (rng() < 0.5) map.decor.push({ type: 'hydrant', x: cx + (rng() * 16 - 8), z: cz + (rng() < 0.5 ? -1 : 1) * (BLOCK / 2 - 1.0), rot: 0 });
      if (rng() < 0.4) map.decor.push({ type: 'trash', x: cx + (rng() < 0.5 ? -1 : 1) * (BLOCK / 2 - 1.0), z: cz + (rng() * 16 - 8), rot: rng() * 6 });

      const inner = BLOCK / 2 - SIDEWALK; // 11

      if (type === 'houses' || type === 'playground') {
        const quads = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
        let qi = 0;
        for (const [qx, qz] of quads) {
          qi++;
          const qcx = cx + qx * inner / 2;
          const qcz = cz + qz * inner / 2;
          const isPlay = type === 'playground' && (qi === 1 || qi === 2);
          if (isPlay) {
            if (qi === 1) {
              map.decor.push({ type: 'slide', x: qcx, z: qcz, rot: 0 });
              map.boxes.push({ minX: qcx - 0.7, maxX: qcx + 0.7, minZ: qcz - 1.8, maxZ: qcz + 1.8 });
            } else {
              map.decor.push({ type: 'swing', x: qcx, z: qcz, rot: Math.PI / 2 });
              map.circles.push({ x: qcx - 1.6, z: qcz, r: 0.25 }, { x: qcx + 1.6, z: qcz, r: 0.25 });
            }
            map.decor.push({ type: 'sandpit', x: qcx, z: qcz, rot: 0 });
            continue;
          }
          if (rng() < 0.22) {
            // garden quadrant
            addTree(qcx + (rng() * 4 - 2), qcz + (rng() * 4 - 2), 1.1 + rng() * 0.3);
            addTree(qcx + qx * 3.5, qcz - qz * 3.5, 0.9);
            map.decor.push({ type: 'flowerbed', x: qcx - qx * 2.5, z: qcz + qz * 2.5, rot: 0 });
            addBush(qcx + qx * 3, qcz + qz * 3.5, 1);
            continue;
          }
          // house! choose which outward side it faces
          const faceX = rng() < 0.5;
          const ox = faceX ? qx : 0;
          const oz = faceX ? 0 : qz;
          const theta = Math.atan2(ox, oz);
          const hcx = qcx - ox * 0.9;
          const hcz = qcz - oz * 0.9;
          const hw = HOUSE_W / 2, hd = HOUSE_D / 2, T = WALL_T;
          const id = map.houses.length;
          const house = {
            id, x: hcx, z: hcz, rot: theta,
            roofColor: pick(ROOF_COLORS),
            wallColor: pick(WALL_COLORS),
            chimney: rng() < 0.6,
            variant: Math.floor(rng() * 3),
            interior: localBoxToWorld(hcx, hcz, theta, -hw + T, hw - T, -hd + T, hd - T),
            outer: localBoxToWorld(hcx, hcz, theta, -hw, hw, -hd, hd),
            door: (() => { const [dx, dz] = rot(0, hd + 0.8, theta); return { x: hcx + dx, z: hcz + dz }; })(),
          };
          map.houses.push(house);
          const wallBoxes = [
            [-hw, hw, -hd, -hd + T],          // back
            [-hw, -hw + T, -hd, hd],          // left
            [hw - T, hw, -hd, hd],            // right
            [-hw, -DOOR_W / 2, hd - T, hd],   // front-left
            [DOOR_W / 2, hw, hd - T, hd],     // front-right
          ];
          for (const b of wallBoxes) map.boxes.push(localBoxToWorld(hcx, hcz, theta, ...b));

          // fence along the front edge of the quadrant, with a gate in front of the door
          const fz = inner / 2 - 0.35 + 0.9; // local z of the fence line (relative to the house centre)
          const fx0 = -inner / 2 + 0.3, fx1 = inner / 2 - 0.3;
          const gate = 1.7;
          for (const [a, b] of [[fx0, -gate], [gate, fx1]]) {
            const p0 = rot(a, fz, theta), p1 = rot(b, fz, theta);
            map.fences.push({ x0: hcx + p0[0], z0: hcz + p0[1], x1: hcx + p1[0], z1: hcz + p1[1] });
            const bx = localBoxToWorld(hcx, hcz, theta, a, b, fz - 0.12, fz + 0.12);
            map.boxes.push(bx);
          }
          // yard decor (local coords -> world)
          const L = (lx, lz) => { const p = rot(lx, lz, theta); return [hcx + p[0], hcz + p[1]]; };
          {
            const [mx, mz] = L(gate + 0.7, fz - 0.6);
            map.decor.push({ type: 'mailbox', x: mx, z: mz, rot: theta, color: pick([0xe8414a, 0x4a6ee0, 0x2fa58c]) });
          }
          if (rng() < 0.8) { const [tx, tz] = L((rng() < 0.5 ? -1 : 1) * (hw + 1.4), -hd + 0.6 + rng() * 2); addTree(tx, tz, 0.8 + rng() * 0.35); }
          for (let f = 0; f < 2; f++) {
            if (rng() < 0.7) { const [px, pz] = L((f ? 1 : -1) * (DOOR_W / 2 + 0.9 + rng() * 1.2), hd + 0.9 + rng() * 0.8); map.decor.push({ type: 'flowerpot', x: px, z: pz, rot: 0, color: pick([0xff8ad8, 0xb07cff, 0xffd84a, 0xff6b6b]) }); }
          }
          if (rng() < 0.7) { const [bx, bz] = L(-(hw - 0.5), hd + 2.2); addBush(bx, bz, 0.8); }
          if (rng() < 0.7) { const [bx, bz] = L(hw - 0.5, hd + 2.2); addBush(bx, bz, 0.8); }
          map.decor.push({ type: 'path', x: L(0, hd + 1.6)[0], z: L(0, hd + 1.6)[1], rot: theta });
        }
        // a big shade tree in the middle of some housing blocks
      } else if (type === 'park') {
        map.decor.push({ type: 'pond', x: cx, z: cz, r: 4.2 });
        map.circles.push({ x: cx, z: cz, r: 4.2 });
        for (let t = 0; t < 8; t++) {
          const a = (t / 8) * Math.PI * 2 + rng() * 0.3;
          const rr = 8 + rng() * 1.5;
          addTree(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, 1 + rng() * 0.4);
        }
        for (const s of [-1, 1]) {
          map.decor.push({ type: 'bench', x: cx + s * 6, z: cz, rot: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
          map.boxes.push({ minX: cx + s * 6 - 0.4, maxX: cx + s * 6 + 0.4, minZ: cz - 1.1, maxZ: cz + 1.1 });
        }
        map.decor.push({ type: 'flowerbed', x: cx, z: cz - 6.3, rot: 0 });
        map.decor.push({ type: 'flowerbed', x: cx, z: cz + 6.3, rot: 0 });
      } else if (type === 'plaza') {
        map.decor.push({ type: 'plazafloor', x: cx, z: cz, rot: 0 });
        map.decor.push({ type: 'fountain', x: cx, z: cz, r: 2.6 });
        map.circles.push({ x: cx, z: cz, r: 2.6 });
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          addTree(cx + sx * 7.5, cz + sz * 7.5, 1.05);
          map.decor.push({ type: 'bench', x: cx + sx * 4.5, z: cz + sz * 6.2, rot: sz > 0 ? Math.PI : 0 });
          map.boxes.push({ minX: cx + sx * 4.5 - 1.1, maxX: cx + sx * 4.5 + 1.1, minZ: cz + sz * 6.2 - 0.4, maxZ: cz + sz * 6.2 + 0.4 });
        }
      }
    }
  }

  // ---- parked cars & road works on road segments ----
  const carColors = [0x3a3f9e, 0xf2f2f2, 0x5fb3a6, 0xe8414a, 0xf5c542, 0x8ad0f0];
  for (let k = 0; k <= N; k++) {
    for (let s = 0; s < N; s++) {
      const along = -half + ROAD + s * (BLOCK + ROAD) + BLOCK / 2;
      const rc = map.roadCenters[k];
      for (const vertical of [false, true]) {
        const r = rng();
        if (r < 0.32) {
          const side = rng() < 0.5 ? -1 : 1;
          const off = (rng() * 2 - 1) * 6;
          const lane = rc + side * (ROAD / 2 - 1.4);
          const x = vertical ? lane : along + off;
          const z = vertical ? along + off : lane;
          const rotY = vertical ? (side > 0 ? 0 : Math.PI) : (side > 0 ? Math.PI / 2 : -Math.PI / 2);
          const kind = rng() < 0.18 ? 'police' : rng() < 0.3 ? 'van' : 'car';
          map.decor.push({ type: kind, x, z, rot: rotY, color: pick(carColors) });
          const hl = kind === 'van' ? 2.2 : 1.95, hwid = 1.0;
          map.boxes.push(vertical
            ? { minX: x - hwid, maxX: x + hwid, minZ: z - hl, maxZ: z + hl }
            : { minX: x - hl, maxX: x + hl, minZ: z - hwid, maxZ: z + hwid });
        } else if (r < 0.40) {
          // road works: barrier + cones
          const x = vertical ? rc + 1.5 : along;
          const z = vertical ? along : rc + 1.5;
          map.decor.push({ type: 'barrier', x, z, rot: vertical ? Math.PI / 2 : 0 });
          map.boxes.push(vertical
            ? { minX: x - 0.3, maxX: x + 0.3, minZ: z - 1.1, maxZ: z + 1.1 }
            : { minX: x - 1.1, maxX: x + 1.1, minZ: z - 0.3, maxZ: z + 0.3 });
          for (let c = 0; c < 3; c++) {
            map.decor.push({ type: 'cone', x: x + (vertical ? (rng() * 2 - 0.2) : (rng() * 5 - 2.5)), z: z + (vertical ? (rng() * 5 - 2.5) : (rng() * 2 - 0.2)), rot: rng() * 6 });
          }
        }
      }
    }
  }

  // ---- forest ring around the outside (visual only; boundary is clamped) ----
  for (let side = 0; side < 4; side++) {
    for (let t = -half - 14; t <= half + 14; t += 3.2 + rng() * 1.5) {
      for (let row = 0; row < 3; row++) {
        const d = half + 3 + row * 4 + rng() * 2;
        const along = t + rng() * 1.5;
        const x = side === 0 ? along : side === 1 ? along : side === 2 ? -d : d;
        const z = side === 0 ? -d : side === 1 ? d : along;
        map.decor.push({ type: 'tree', x, z, s: 1.1 + rng() * 0.7, rot: rng() * 6.28, v: rng() });
      }
    }
  }

  buildGrid(map);
  return map;
}

// ---------- spatial grid for colliders ----------
const GRID = 8;
function buildGrid(map) {
  const cells = new Map();
  const add = (key, item) => { let a = cells.get(key); if (!a) cells.set(key, a = []); a.push(item); };
  const keyOf = (gx, gz) => gx * 10007 + gz;
  for (const b of map.boxes) {
    for (let gx = Math.floor(b.minX / GRID); gx <= Math.floor(b.maxX / GRID); gx++)
      for (let gz = Math.floor(b.minZ / GRID); gz <= Math.floor(b.maxZ / GRID); gz++) add(keyOf(gx, gz), { b });
  }
  for (const c of map.circles) {
    for (let gx = Math.floor((c.x - c.r) / GRID); gx <= Math.floor((c.x + c.r) / GRID); gx++)
      for (let gz = Math.floor((c.z - c.r) / GRID); gz <= Math.floor((c.z + c.r) / GRID); gz++) add(keyOf(gx, gz), { c });
  }
  map._grid = cells;
  map._keyOf = keyOf;
}

function nearbyColliders(map, x, z, r) {
  const out = new Set();
  for (let gx = Math.floor((x - r) / GRID); gx <= Math.floor((x + r) / GRID); gx++)
    for (let gz = Math.floor((z - r) / GRID); gz <= Math.floor((z + r) / GRID); gz++) {
      const a = map._grid.get(map._keyOf(gx, gz));
      if (a) for (const it of a) out.add(it);
    }
  return out;
}

// Push a circle (x,z,r) out of all colliders. Returns [x, z].
export function resolveCollision(map, x, z, r = PLAYER_R) {
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (const it of nearbyColliders(map, x, z, r + 0.5)) {
      if (it.b) {
        const b = it.b;
        const px = Math.max(b.minX, Math.min(x, b.maxX));
        const pz = Math.max(b.minZ, Math.min(z, b.maxZ));
        let dx = x - px, dz = z - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            x = px + (dx / d) * r; z = pz + (dz / d) * r;
          } else {
            // centre inside the box: push out along the shallowest axis
            const l = x - b.minX, rr = b.maxX - x, t = z - b.minZ, bb = b.maxZ - z;
            const m = Math.min(l, rr, t, bb);
            if (m === l) x = b.minX - r; else if (m === rr) x = b.maxX + r; else if (m === t) z = b.minZ - r; else z = b.maxZ + r;
          }
          moved = true;
        }
      } else {
        const c = it.c;
        const dx = x - c.x, dz = z - c.z;
        const d2 = dx * dx + dz * dz;
        const rr = c.r + r;
        if (d2 < rr * rr) {
          const d = Math.sqrt(d2) || 1e-4;
          x = c.x + (dx / d) * rr; z = c.z + (dz / d) * rr;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  const lim = map.half - r;
  x = Math.max(-lim, Math.min(lim, x));
  z = Math.max(-lim, Math.min(lim, z));
  return [x, z];
}

export function isFree(map, x, z, r = PLAYER_R) {
  if (Math.abs(x) > map.half - r || Math.abs(z) > map.half - r) return false;
  for (const it of nearbyColliders(map, x, z, r + 0.5)) {
    if (it.b) {
      const b = it.b;
      const px = Math.max(b.minX, Math.min(x, b.maxX));
      const pz = Math.max(b.minZ, Math.min(z, b.maxZ));
      if ((x - px) ** 2 + (z - pz) ** 2 < r * r) return false;
    } else {
      const c = it.c;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) return false;
    }
  }
  return true;
}

// Index of the house whose interior contains (x,z), or -1.
export function houseAt(map, x, z) {
  for (const h of map.houses) {
    const b = h.interior;
    if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return h.id;
  }
  return -1;
}

// Height of the ground (blocks/sidewalks are raised a little above the road)
export function groundHeight(map, x, z) {
  if (houseAt(map, x, z) >= 0) return 0.32;
  const step = BLOCK + ROAD;
  const lx = x + map.half - ROAD, lz = z + map.half - ROAD;
  const i = Math.floor(lx / step), j = Math.floor(lz / step);
  if (i < 0 || j < 0 || i >= map.N || j >= map.N) return 0;
  const ox = lx - i * step, oz = lz - j * step;
  if (ox < 0 || oz < 0 || ox > BLOCK || oz > BLOCK) return 0;
  return 0.22;
}

// Stratified sampling: split the playable area into a grid of cells and choose one free point
// per cell, so words / power-ups are spread evenly with no big empty areas.
export function stratifiedCells(map, cellSize, clearance = 0.9) {
  const n = Math.max(1, Math.round(map.extent / cellSize));
  const size = map.extent / n;
  const cells = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      cells.push({
        idx: cells.length,
        minX: -map.half + i * size, minZ: -map.half + j * size, size,
      });
    }
  }
  return cells.filter((c) => randomPointInCell(map, c, Math.random, clearance) !== null);
}

export function randomPointInCell(map, cell, rand = Math.random, clearance = 0.9) {
  const pad = 0.6;
  for (let t = 0; t < 40; t++) {
    const x = cell.minX + pad + rand() * (cell.size - pad * 2);
    const z = cell.minZ + pad + rand() * (cell.size - pad * 2);
    if (isFree(map, x, z, clearance)) return [x, z];
  }
  return null;
}

export function randomFreePoint(map, rand = Math.random, { outdoors = false, clearance = PLAYER_R + 0.1 } = {}) {
  for (let t = 0; t < 400; t++) {
    const x = (rand() * 2 - 1) * (map.half - 2);
    const z = (rand() * 2 - 1) * (map.half - 2);
    if (!isFree(map, x, z, clearance)) continue;
    if (outdoors && houseAt(map, x, z) >= 0) continue;
    return [x, z];
  }
  return [0, map.half - 4.5];
}
