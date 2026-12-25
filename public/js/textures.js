// Word Chase - procedural textures. Everything is generated in code (no image downloads).
//
// The town uses ONE material: every surface type is a layer of a texture array, chosen per vertex.
// That keeps buildings, roads and props merged into a handful of draw calls while still giving
// each surface its own colour detail, bumps and shininess.
import * as THREE from 'three';

export const SIZE = 256;

// Shared by every animated material (wind, water)
export const uTime = { value: 0 };
export const uBump = { value: 1 }; // surface bumps, 0 on low quality

// ---------------------------------------------------------------- tileable noise
function hash(x, y, s) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const wrap = (i, p) => ((i % p) + p) % p;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function noise(u, v, px, py, s) {
  const x = u * px, y = v * py;
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const x0 = wrap(xi, px), x1 = wrap(xi + 1, px), y0 = wrap(yi, py), y1 = wrap(yi + 1, py);
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function fbm(u, v, p, s, oct = 3) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) { sum += noise(u, v, p, p, s + o) * amp; tot += amp; amp *= 0.5; p *= 2; }
  return sum / tot;
}
// Worley noise: [distance to nearest point, gap to the second nearest, id of the nearest]
function cells(u, v, p, s) {
  const x = u * p, y = v * p, xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = wrap(xi + i, p), cy = wrap(yi + j, p);
    const dx = xi + i + 0.15 + 0.7 * hash(cx, cy, s) - x, dy = yi + j + 0.15 + 0.7 * hash(cx, cy, s + 9) - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < d1) { d2 = d1; d1 = d; id = hash(cx, cy, s + 5); } else if (d < d2) d2 = d;
  }
  return [d1, d2 - d1, id];
}
// Rows of offset rectangles (bricks, shingles, pavers): [row-local x, row-local y, id]
function rows(u, v, nx, ny, s) {
  const y = v * ny, r = Math.floor(y);
  const x = u * nx + (r % 2) * 0.5, c = Math.floor(x);
  return [x - c, y - r, hash(wrap(c, nx), wrap(r, ny), s)];
}
const g = (m, h, rough) => [m, m, m, h, rough]; // neutral grey shade

// ---------------------------------------------------------------- layers
// size = world units covered by one tile; fn returns [r, g, b multipliers, height, roughness]
const DEFS = {
  PLAIN: { size: 2, bump: 0.4, fn: (u, v) => g(0.95 + 0.1 * fbm(u, v, 8, 1), 0.5, 0.75) },
  ASPHALT: { size: 6, bump: 1.6, fn: (u, v) => {
    const grit = noise(u, v, 110, 110, 11), patch = fbm(u, v, 4, 12);
    const crack = smooth(0.022, 0.0, cells(u + 0.12 * fbm(u, v, 7, 15), v + 0.12 * fbm(u, v, 7, 19), 3, 13)[1]) * smooth(0.5, 0.65, patch);
    const m = 0.84 + 0.22 * patch + (grit - 0.5) * 0.28 + (grit > 0.93 ? 0.25 : 0) - crack * 0.25;
    return g(m, 0.5 + (grit - 0.5) * 0.5 - crack * 0.5, 0.94);
  } },
  SLABS: { size: 4, bump: 2.2, fn: (u, v) => {
    const x = u * 2 % 1, y = v * 2 % 1, id = hash(Math.floor(u * 2), Math.floor(v * 2), 21);
    const e = Math.min(x, 1 - x, y, 1 - y), j = smooth(0.008, 0.03, e);
    const m = (0.92 + 0.12 * id + 0.14 * (fbm(u, v, 10, 22) - 0.5) + 0.12 * (noise(u, v, 120, 120, 23) - 0.5)) * (0.68 + 0.32 * j);
    return g(m, 0.15 + 0.7 * j, 0.88);
  } },
  GRASS: { size: 4, bump: 1.8, fn: (u, v) => {
    const blades = noise(u + 0.01 * noise(u, v, 20, 20, 33), v, 128, 40, 31) * 0.6 + noise(u, v, 60, 128, 32) * 0.4;
    const p = fbm(u, v, 5, 34);
    const m = 0.72 + 0.3 * p + 0.42 * (blades - 0.35);
    return [m * (0.94 + 0.2 * p), m, m * 0.86, blades, 0.95];
  } },
  STUCCO: { size: 2.5, bump: 1.5, fn: (u, v) => {
    const a = fbm(u, v, 26, 41, 3), stain = fbm(u, v, 3, 42);
    return g(0.9 + 0.12 * stain + 0.1 * (a - 0.5), a, 0.9);
  } },
  SIDING: { size: 2.4, bump: 3, fn: (u, v) => {
    const y = v * 8 % 1, row = Math.floor(v * 8), grain = noise(u, v, 6, 128, 51);
    const lap = smooth(0, 0.1, y); // shadow line under each lapped board
    return g((0.93 + 0.08 * hash(row, 3, 52) + 0.07 * (grain - 0.5)) * (0.62 + 0.38 * lap), lap * (1 - 0.55 * y), 0.8);
  } },
  BRICK: { size: 1.6, bump: 2.6, fn: (u, v) => {
    const [x, y, id] = rows(u, v, 4, 10, 61);
    const e = Math.min(Math.min(x, 1 - x) * 2.5, Math.min(y, 1 - y)), b = smooth(0.05, 0.16, e);
    const n = fbm(u, v, 24, 62), m = 0.7 + 0.45 * id + 0.25 * (n - 0.5);
    return b < 0.5 ? [1.45, 1.6, 1.65, 0.1, 0.95] : [m * 1.05, m * 0.98, m * 0.95, 0.6 + 0.3 * n, 0.88];
  } },
  SHINGLE: { size: 2.2, bump: 3.2, fn: (u, v) => {
    const [x, y, id] = rows(u, v, 7, 8, 71);
    const side = smooth(0.0, 0.05, Math.min(x, 1 - x)), lip = smooth(0, 0.14, y);
    const n = noise(u, v, 90, 90, 72);
    return g((0.8 + 0.3 * id + 0.14 * (n - 0.5)) * (0.55 + 0.45 * Math.min(side, lip)), Math.min(side, lip) * (1 - 0.65 * y), 0.82);
  } },
  WOOD: { size: 1.6, bump: 1.5, fn: (u, v) => { // grain runs along v
    const b = Math.floor(u * 5), x = u * 5 % 1, id = hash(b, 1, 81);
    const warp = 0.02 * noise(u, v, 10, 4, 82);
    const grain = noise(u + warp + id, v, 100, 4, 83), ring = 0.5 + 0.5 * Math.sin((u * 60 + 3 * noise(u, v, 5, 3, 84)) * 2.2);
    const gap = smooth(0.0, 0.06, Math.min(x, 1 - x));
    const m = (0.84 + 0.18 * id + 0.2 * (grain - 0.5) + 0.08 * ring) * (0.6 + 0.4 * gap);
    return [m * 1.03, m, m * 0.93, 0.3 + 0.5 * gap + 0.2 * grain, 0.75];
  } },
  BARK: { size: 1.2, bump: 3.5, fn: (u, v) => {
    const r = noise(u + 0.06 * noise(u, v, 6, 6, 91), v, 14, 4, 92), f = noise(u, v, 70, 20, 93);
    const h = smooth(0.3, 0.65, r);
    return g(0.62 + 0.45 * h + 0.25 * (f - 0.5), h, 0.95);
  } },
  LEAF: { size: 1.5, bump: 2.6, fn: (u, v) => {
    const [d, gap, id] = cells(u, v, 13, 101), [d2, , id2] = cells(u, v, 22, 102);
    const m = 0.62 + 0.42 * id + 0.22 * id2 - 0.35 * d - 0.12 * d2 + 0.2 * smooth(0, 0.25, gap);
    return [m * (0.94 + 0.16 * id), m, m * (0.8 + 0.15 * id2), 1 - d, 0.8];
  } },
  PAINT: { size: 2, bump: 0.15, fn: (u, v) => g(0.97 + 0.05 * fbm(u, v, 5, 111), 0.5, 0.34) },
  COBBLE: { size: 3, bump: 3, fn: (u, v) => {
    const [d, gap, id] = cells(u, v, 9, 121), j = smooth(0.03, 0.16, gap);
    const m = (0.84 + 0.26 * id + 0.16 * (noise(u, v, 80, 80, 122) - 0.5)) * (0.6 + 0.4 * j);
    return [m, m * 0.985, m * 0.96, j * (1 - 0.5 * d), 0.85];
  } },
  SOIL: { size: 1.2, bump: 3, fn: (u, v) => { const n = fbm(u, v, 14, 131), c = cells(u, v, 16, 132); return g(0.62 + 0.6 * n + 0.15 * c[2], n + 0.4 * (1 - c[0]), 1); } },
  GLASS: { size: 2.4, bump: 0, fn: (u, v) => {
    const s = smooth(0.4, 0.5, noise(u + v * 0.5, 0.5, 5, 1, 141)) * 0.35;
    return [0.68 + s, 0.75 + s, 0.85 + s, 0.5, 0.08];
  } },
  FABRIC: { size: 0.6, bump: 1.6, fn: (u, v) => {
    const w = Math.sin(u * Math.PI * 48) * Math.sin(v * Math.PI * 48);
    return g(0.93 + 0.1 * w + 0.1 * (fbm(u, v, 8, 151) - 0.5), 0.5 + 0.5 * w, 1);
  } },
  SAND: { size: 2, bump: 1.4, fn: (u, v) => {
    const r = 0.5 + 0.5 * Math.sin((v * 12 + 0.8 * fbm(u, v, 4, 161)) * Math.PI * 2), n = noise(u, v, 128, 128, 162);
    return g(0.88 + 0.1 * r + 0.14 * (n - 0.5), 0.6 * r + 0.4 * n, 1);
  } },
  STONE: { size: 2.4, bump: 2.2, fn: (u, v) => {
    const n = fbm(u, v, 7, 171, 4), v2 = smooth(0.04, 0, Math.abs(fbm(u, v, 5, 175) - 0.5));
    return g(0.78 + 0.42 * n - 0.12 * v2, n, 0.85);
  } },
};
const NAMES = Object.keys(DEFS);
export const L = Object.fromEntries(NAMES.map((n, i) => [n, i]));
export const LAYER_SCALE = NAMES.map((n) => 1 / DEFS[n].size);

let arrays = null;
function layerArrays() {
  if (arrays) return arrays;
  const N = SIZE, n = NAMES.length, px = N * N * 4;
  const col = new Uint8Array(px * n), nor = new Uint8Array(px * n), h = new Float32Array(N * N);
  NAMES.forEach((name, l) => {
    const { fn, bump } = DEFS[name], base = l * px;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c = fn(x / N, y / N), i = y * N + x, o = base + i * 4;
      for (let k = 0; k < 3; k++) col[o + k] = clamp01(c[k] * 0.5) * 255; // 0.5 = unchanged colour
      col[o + 3] = c[4] * 255;
      h[i] = c[3];
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = base + (y * N + x) * 4;
      const dx = (h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) * bump;
      const dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * bump;
      const s = 1 / Math.hypot(dx, dy, 1);
      nor[o] = (-dx * s * 0.5 + 0.5) * 255; nor[o + 1] = (-dy * s * 0.5 + 0.5) * 255; nor[o + 2] = (s * 0.5 + 0.5) * 255; nor[o + 3] = 255;
    }
  });
  const make = (data) => {
    const t = new THREE.DataArrayTexture(data, N, N, n);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  };
  arrays = { col: { value: make(col) }, nor: { value: make(nor) } };
  return arrays;
}

// Sharpness of surfaces seen at a shallow angle
export function setTextureDetail(anisotropy) {
  const a = layerArrays();
  for (const t of [a.col.value, a.nor.value]) if (t.anisotropy !== anisotropy) { t.anisotropy = anisotropy; t.needsUpdate = true; }
}

// Vertex-coloured standard material that reads its surface detail from the texture array.
// wind: 0 = still, otherwise how far foliage sways.
export function townMaterial({ wind = 0, ...opts } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...opts });
  const tex = layerArrays();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tCol = tex.col; sh.uniforms.tNor = tex.nor; sh.uniforms.uBump = uBump; sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aTex; varying vec2 vTuv; flat varying float vLayer; varying vec2 vMacro; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTuv = aTex.xy; vLayer = aTex.z;
        ${wind ? `{ vec3 wp = vec3(0.0);
          #ifdef USE_INSTANCING
          wp = instanceMatrix[3].xyz;
          #endif
          float k = max(0.0, transformed.y - 0.6) * ${wind.toFixed(3)};
          transformed.xz += k * vec2(sin(uTime * 1.3 + wp.x * 0.4 + transformed.y), cos(uTime * 1.05 + wp.z * 0.4)); }` : ''}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n vMacro = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2DArray tCol; uniform sampler2DArray tNor; uniform float uBump;
        varying vec2 vTuv; flat varying float vLayer; varying vec2 vMacro; float townRough;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 tc = texture(tCol, vec3(vTuv, vLayer));
        diffuseColor.rgb *= tc.rgb * 2.0;
        townRough = tc.a;
        if (uBump > 0.0 && vLayer < 3.5) { // big flat areas: break up the tiling with broad patches
          float mac = texture(tCol, vec3(vMacro * 0.013, 4.0)).g + texture(tCol, vec3(vMacro.yx * 0.031, 4.0)).g;
          diffuseColor.rgb *= 0.55 + 0.48 * mac;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * townRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uBump > 0.0) {
          vec3 nt = texture(tNor, vec3(vTuv, vLayer)).xyz * 2.0 - 1.0;
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
          vec2 s0 = dFdx(vTuv), s1 = dFdy(vTuv);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
          vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
          float det = max(dot(T, T), dot(B, B));
          float inv = det == 0.0 ? 0.0 : uBump * inversesqrt(det);
          normal = normalize(T * nt.x * inv + B * nt.y * inv + normal * nt.z);
        }`);
  };
  m.customProgramCacheKey = () => `town:${wind}`;
  return m;
}

// ---------------------------------------------------------------- small sprite textures
const cache = new Map();
function canvasTex(key, w, h, draw, colour = true) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData.shared = true; // survives map changes
  cache.set(key, t);
  return t;
}

// A spray of leaves on a transparent card
export const leafTexture = () => canvasTex('leaf', 128, 128, (x) => {
  x.fillStyle = 'rgba(150,150,150,0)'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 34; i++) {
    const a = hash(i, 1, 7) * 6.283, r = Math.sqrt(hash(i, 2, 7)) * 46, s = 9 + hash(i, 3, 7) * 7;
    const l = 150 + Math.floor(hash(i, 4, 7) * 105);
    x.save();
    x.translate(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
    x.rotate(a + (hash(i, 5, 7) - 0.5));
    x.fillStyle = `rgb(${l},${l},${l - 12})`;
    x.beginPath(); x.moveTo(-s, 0); x.quadraticCurveTo(0, -s * 0.75, s * 1.15, 0); x.quadraticCurveTo(0, s * 0.75, -s, 0); x.fill();
    x.strokeStyle = 'rgba(70,70,70,.45)'; x.lineWidth = 1.2;
    x.beginPath(); x.moveTo(-s, 0); x.lineTo(s, 0); x.stroke();
    x.restore();
  }
});

// One feather: quill at the bottom, barbs angled towards the tip
export const featherTexture = () => canvasTex('feather', 64, 128, (x) => {
  const half = (t) => 27 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.87)), 0.62);
  for (let y = 0; y < 126; y++) {
    const t = 1 - y / 126, w = half(t);
    for (const s of [-1, 1]) for (let k = 0; k < w; k++) {
      const barb = 0.5 + 0.5 * Math.sin((y + k * 0.9) * 0.95);
      if (k > w * (0.86 + 0.14 * barb)) continue;
      const l = 196 + 34 * barb + 24 * (k / w) - (1 - t) * 26;
      x.fillStyle = `rgb(${l | 0},${l | 0},${l | 0})`;
      x.fillRect(32 + s * k - (s < 0 ? 1 : 0), y, 1, 1);
    }
  }
  x.strokeStyle = 'rgb(252,250,240)'; x.lineWidth = 2.2;
  x.beginPath(); x.moveTo(32, 128); x.lineTo(32, 12); x.stroke();
});

export const shadowTexture = () => canvasTex('shadow', 64, 64, (x) => {
  const gr = x.createRadialGradient(32, 32, 4, 32, 32, 32);
  gr.addColorStop(0, 'rgba(20,24,40,.62)'); gr.addColorStop(0.55, 'rgba(20,24,40,.3)'); gr.addColorStop(1, 'rgba(20,24,40,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
});

// Fur strands: R = how tall the strand at this point is, G = its shade, B = soft clumps
export function furTexture() {
  if (cache.has('fur')) return cache.get('fur');
  const N = 256, d = new Uint8Array(N * N * 4), P = 64;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, o = (y * N + x) * 4;
    const [dist, , id] = cells(u, v, P, 201);
    const tall = (0.45 + 0.55 * id) * clamp01(1.25 - dist * 1.7);
    d[o] = clamp01(tall) * 255; d[o + 1] = id * 255; d[o + 2] = fbm(u, v, 9, 202) * 255; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.userData.shared = true; t.needsUpdate = true;
  cache.set('fur', t);
  return t;
}
