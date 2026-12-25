// Word Chase - client entry point
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';
import {
  generateMap, resolveCollision, houseAt, groundHeight, isFree, randomFreePoint, PLAYER_R,
} from '/shared/map.js';
import { COLORS, AVATARS, PHYS, ability, recommendedSettings } from '/shared/settings.js';
import { buildWorld, updateHouseFading, setWorldQuality } from './world.js';
import { Character, setFurDetail } from './characters.js';
import { uTime, uBump, setTextureDetail } from './textures.js';
import { Quality } from './quality.js';
import { WordItem, PowerupItem, POWERUP_INFO } from './items.js';
import { Effects } from './effects.js';
import { Input } from './input.js';
import { CategoryPanel, savedCategories } from './categories.js';
import { Minimap } from './minimap.js';
import { sfx } from './audio.js';
import {
  $, esc, show, toast, feed, popup, banner, hideBanner, renderGameList, buildSettingsForm, readSettingsForm,
  fillSettingsForm, renderWaiting, renderRoundEnd, renderGameOver, renderScoreboard, AVATAR_EMOJI,
} from './ui.js';

// ====================================================================== renderer & scene
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;

const SKY = 0xbfe6ff;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 75, 175);
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.5, 450);
camera.position.set(0, 30, 40);

// sky dome: gradient, sun glow and a few drifting clouds
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uTime, uGround: { value: new THREE.Color(SKY) } },
  vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 vD; uniform float uTime; uniform vec3 uGround;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      vec3 d = normalize(vD);
      vec3 c = mix(vec3(0.521, 0.791, 1.0), vec3(0.10, 0.36, 0.82), pow(max(d.y - 0.02, 0.0), 0.7));
      c += vec3(1.0, 0.75, 0.42) * (0.5 * pow(max(dot(d, normalize(vec3(28.0, 48.0, 18.0))), 0.0), 48.0));
      if (d.y > 0.03) {
        vec2 p = d.xz / (d.y + 0.12) * 1.5 + uTime * 0.012;
        float f = n(p) * 0.55 + n(p * 2.1) * 0.28 + n(p * 4.3) * 0.17;
        c = mix(c, vec3(1.0), smoothstep(0.52, 0.78, f) * smoothstep(0.03, 0.22, d.y) * 0.92);
      }
      c = mix(uGround, c, smoothstep(-0.02, 0.02, d.y));
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(380, 24, 16), skyMat);
sky.renderOrder = 1; // after the town, so hidden sky costs nothing
sky.frustumCulled = false;
scene.add(sky);
// reflections for windows, cars, water and eyes come from that same sky
const envMap = (() => {
  const s2 = new THREE.Scene();
  const m = skyMat.clone();
  m.uniforms.uGround.value = new THREE.Color(0x8fa57c);
  s2.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), m));
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(s2, 0, 0.1, 100).texture;
  pm.dispose();
  return t;
})();

const hemi = new THREE.HemisphereLight(0xf2f6ff, 0xb9bd9c, 1.35);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 160 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

// tilt-shift post-processing (like the reference miniature look)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const hBlur = new ShaderPass(HorizontalTiltShiftShader);
const vBlur = new ShaderPass(VerticalTiltShiftShader);
composer.addPass(hBlur);
composer.addPass(vBlur);
composer.addPass(new OutputPass());
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
let blurPref = null; // null = decided by the quality level
try { const v = localStorage.getItem('wc-tilt'); if (v !== null) blurPref = v === '1'; } catch { /* ignore */ }
let tiltShift = false;
let shadowEvery = 1; // redraw shadows every n frames
let frameNo = 0;

function applyQuality(q) {
  const ratio = Math.min(devicePixelRatio, q.pixels) * q.scale;
  renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt.samples !== q.samples) { rt.samples = q.samples; rt.dispose(); }
  if (sun.shadow.mapSize.x !== q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  shadowEvery = q.shadowEvery || 1;
  renderer.shadowMap.autoUpdate = shadowEvery === 1;
  uBump.value = q.bump;
  setTextureDetail(q.bump ? 4 : 1);
  scene.environment = q.env ? envMap : null;
  scene.environmentIntensity = q.env;
  hemi.intensity = q.env ? 1.0 : 1.5;
  setFurDetail(q.fur);
  if (S.world) setWorldQuality(S.world, q);
  tiltShift = blurPref ?? q.blur;
}
const quality = new Quality(isTouch, applyQuality);

function onResize() {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  hBlur.uniforms.h.value = 2.2 / innerWidth;
  vBlur.uniforms.v.value = 2.2 / innerHeight;
  hBlur.uniforms.r.value = vBlur.uniforms.r.value = 0.5;
}
addEventListener('resize', onResize);
onResize();

const effects = new Effects(scene);
const input = new Input(canvas);
const minimap = new Minimap($('#minimap'));

// ====================================================================== state
const S = {
  screen: 'menu',
  myId: null,
  categories: [],
  games: [],
  game: null,          // lobby state from server
  profile: loadProfile(),
  map: null,
  mapKey: '',
  world: null,
  round: null,
  phase: 'lobby',
  players: new Map(),  // id -> remote/local player record
  words: new Map(),
  powerups: new Map(),
  me: null,
  npcs: [],
  roundEndData: null,
};
applyQuality(quality.current());

function loadProfile() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem('wc-profile') || '{}'); } catch { /* ignore */ }
  return {
    name: typeof p.name === 'string' ? p.name : '',
    color: COLORS.includes(p.color) ? p.color : COLORS[Math.floor(Math.random() * COLORS.length)],
    avatar: AVATARS.includes(p.avatar) ? p.avatar : AVATARS[Math.floor(Math.random() * AVATARS.length)],
  };
}
function saveProfile() {
  try { localStorage.setItem('wc-profile', JSON.stringify(S.profile)); } catch { /* ignore */ }
}

// ====================================================================== world management
function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map && !m.map.userData.shared) m.map.dispose(); m.dispose(); });
  });
}

function setMap(size, seed) {
  const key = `${size}:${seed}`;
  if (S.mapKey === key) return;
  if (S.world) { S.world.root.removeFromParent(); disposeObject(S.world.root); }
  S.map = generateMap(size, seed);
  S.world = buildWorld(S.map);
  setWorldQuality(S.world, quality.current());
  scene.add(S.world.root);
  S.mapKey = key;
  minimap.setMap(S.map);
}

// ====================================================================== menu backdrop (wandering NPCs)
function startMenuScene() {
  setMap('medium', 20240611);
  for (const n of S.npcs) n.char.dispose();
  S.npcs = [];
  const rand = mulberry(42);
  for (let i = 0; i < 7; i++) {
    const ch = new Character({ color: COLORS[(i * 5) % COLORS.length], avatar: AVATARS[i % AVATARS.length], showLabel: false });
    const [x, z] = randomFreePoint(S.map, () => 0.3 + rand() * 0.4, { outdoors: true });
    ch.group.position.set(x, 0, z);
    scene.add(ch.group);
    S.npcs.push({ char: ch, x, z, ry: 0, tx: x, tz: z, wait: rand() * 2 });
  }
  S.npcs[0].char.setTagger(true);
}
function mulberry(seed) {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function updateNpcs(dt, t) {
  for (const n of S.npcs) {
    const dx = n.tx - n.x, dz = n.tz - n.z;
    const d = Math.hypot(dx, dz);
    let speed = 0;
    if (n.wait > 0) n.wait -= dt;
    else if (d < 0.5) {
      n.wait = 0.5 + Math.random() * 2;
      const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 14;
      const tx = Math.max(-30, Math.min(30, n.x + Math.cos(a) * r)), tz = Math.max(-30, Math.min(30, n.z + Math.sin(a) * r));
      if (isFree(S.map, tx, tz)) { n.tx = tx; n.tz = tz; }
    } else {
      speed = 3.5;
      const nx = n.x + (dx / d) * speed * dt, nz = n.z + (dz / d) * speed * dt;
      const [rx, rz] = resolveCollision(S.map, nx, nz);
      if (Math.hypot(rx - nx, rz - nz) > 0.01) { n.tx = n.x; n.tz = n.z; }
      n.x = rx; n.z = rz;
      n.ry = lerpAngle(n.ry, Math.atan2(dx, dz), Math.min(1, dt * 10));
    }
    n.char.group.position.set(n.x, groundHeight(S.map, n.x, n.z), n.z);
    n.char.group.rotation.y = n.ry;
    n.char.animate(dt, speed ? 0.6 : 0, t);
  }
}

// ====================================================================== character preview
const preview = (() => {
  const c = $('#preview');
  const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.setSize(c.clientWidth || 180, c.clientHeight || 180, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x9ad08a, 1.6));
  sc.environment = null;
  const dl = new THREE.DirectionalLight(0xffffff, 2.2);
  dl.position.set(2, 4, 3);
  sc.add(dl);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  cam.position.set(0, 1.6, 5.4);
  cam.lookAt(0, 1.1, 0);
  let ch = null;
  return {
    set(color, avatar) {
      if (ch) ch.dispose();
      ch = new Character({ color, avatar, showLabel: false });
      sc.add(ch.group);
    },
    render(dt, t) {
      if (!ch || S.screen !== 'menu') return;
      ch.group.rotation.y = Math.sin(t * 0.8) * 0.6;
      ch.animate(dt, 0, t);
      ch.coat?.setShells(18);
      r.render(sc, cam);
    },
  };
})();

// ====================================================================== menu UI
function initMenu() {
  const nameEl = $('#playerName');
  nameEl.value = S.profile.name;
  nameEl.addEventListener('input', () => { S.profile.name = nameEl.value.trim(); saveProfile(); });
  const cp = $('#colorPicker');
  cp.innerHTML = '';
  for (const c of COLORS) {
    const b = document.createElement('button');
    b.className = `swatch${c === S.profile.color ? ' sel' : ''}`;
    b.style.background = c;
    b.title = c;
    b.onclick = () => { S.profile.color = c; saveProfile(); cp.querySelectorAll('.swatch').forEach((x) => x.classList.toggle('sel', x === b)); preview.set(S.profile.color, S.profile.avatar); };
    cp.appendChild(b);
  }
  const ap = $('#avatarPicker');
  ap.innerHTML = '';
  for (const a of AVATARS) {
    const b = document.createElement('button');
    b.className = `avatar-btn${a === S.profile.avatar ? ' sel' : ''}`;
    b.textContent = `${AVATAR_EMOJI[a]} ${a}`;
    b.onclick = () => { S.profile.avatar = a; saveProfile(); ap.querySelectorAll('.avatar-btn').forEach((x) => x.classList.toggle('sel', x === b)); preview.set(S.profile.color, S.profile.avatar); };
    ap.appendChild(b);
  }
  preview.set(S.profile.color, S.profile.avatar);

  $('#createBtn').onclick = () => {
    if (!checkName()) return;
    sfx.unlock();
    socket.emit('createGame', { playerName: S.profile.name, color: S.profile.color, avatar: S.profile.avatar, gameName: $('#gameName').value.trim(), settings: { customCategories: savedCategories() } }, (res) => {
      if (!res.ok) return toast(res.error, true);
      S.myId = res.you;
    });
  };
  $('#leaveBtn').onclick = () => leaveGame();
  // flush any edit made a moment ago so the game starts with exactly what is on screen
  $('#startBtn').onclick = () => sendSettings(() => socket.emit('startGame', (res) => { if (!res.ok) toast(res.error, true); }));
  $('#goLobbyBtn').onclick = () => socket.emit('backToLobby', () => {});
  $('#goLeaveBtn').onclick = () => leaveGame();
  $('#quitBtn').onclick = () => { if (confirm('Leave this game?')) leaveGame(); };
  const mute = $('#muteBtn');
  mute.textContent = sfx.isMuted() ? '🔇' : '🔊';
  mute.onclick = () => { mute.textContent = sfx.toggleMute() ? '🔇' : '🔊'; };
  $('#qualityBtn').onclick = () => {
    const m = quality.cycle();
    toast(`Graphics: ${m === 'auto' ? 'auto (adjusts to your device)' : m}`);
    $('#qualityBtn').blur();
  };
  $('#gfxBtn').onclick = () => {
    tiltShift = blurPref = !tiltShift;
    try { localStorage.setItem('wc-tilt', tiltShift ? '1' : '0'); } catch { /* ignore */ }
    toast(`Tilt-shift blur ${tiltShift ? 'on' : 'off'}`);
    $('#gfxBtn').blur();
  };
}

function checkName() {
  if (!S.profile.name) {
    toast('Type your name first! ✏️', true);
    $('#playerName').focus();
    return false;
  }
  return true;
}

function joinGame(id) {
  if (!checkName()) return;
  sfx.unlock();
  socket.emit('joinGame', { gameId: id, playerName: S.profile.name, color: S.profile.color, avatar: S.profile.avatar }, (res) => {
    if (!res.ok) { toast(res.error, true); socket.emit('listGames', (g) => { S.games = g; renderGameList(g, joinGame); }); return; }
    S.myId = res.you;
  });
}

function leaveGame() {
  socket.emit('leaveGame', (res) => { if (res && res.games) { S.games = res.games; renderGameList(S.games, joinGame); } });
  S.game = null;
  clearRound();
  setScreen('menu');
}

let settingsTimer = null;
let catPanel = null;
function initSettingsForm() {
  buildSettingsForm($('#settingsForm'), () => queueSettings());
  catPanel = new CategoryPanel(S.categories, () => queueSettings());
  $('#recBtn').onclick = () => {
    if (!S.game) return;
    const rec = recommendedSettings(Math.max(2, S.game.players.length));
    fillSettingsForm($('#settingsForm'), { ...S.game.settings, ...rec }, false);
    $('#recBtn').blur();
    sendSettings();
    toast('⭐ Recommended settings applied');
  };
}
function sendSettings(done) {
  clearTimeout(settingsTimer);
  settingsTimer = null;
  if (!S.game || S.game.hostId !== S.myId) return done && done();
  socket.emit('updateSettings', { ...readSettingsForm($('#settingsForm')), ...catPanel.value() }, (res) => {
    if (res && !res.ok) toast(res.error, true);
    if (done) done();
  });
}
function queueSettings() {
  if (!S.game || S.game.hostId !== S.myId) return;
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => sendSettings(), 250);
}
function showSettings(g) {
  const readonly = g.hostId !== S.myId;
  if (settingsTimer === null || readonly) fillSettingsForm($('#settingsForm'), g.settings, readonly);
  catPanel.load(g.settings, readonly, g.id);
}

function setScreen(name) {
  S.screen = name;
  show('menu', name === 'menu');
  show('waiting', name === 'waiting');
  show('hud', name === 'game');
  if (name !== 'game') { show('roundEnd', false); show('gameOver', false); }
  show('touch', name === 'game' && isTouch);
  input.enabled = name === 'game';
  input.keys.clear();
  // make sure no focused menu button can swallow Space / Enter during play
  if (name === 'game' && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (name === 'menu') {
    clearRound();
    startMenuScene();
  } else {
    for (const n of S.npcs) n.char.dispose();
    S.npcs = [];
  }
}

// ====================================================================== networking
const socket = io({ transports: ['websocket', 'polling'] });
socket.on('connect', () => {
  S.myId = socket.id;
  const c = $('#conn'); c.textContent = 'online'; c.classList.remove('off');
});
socket.on('disconnect', () => {
  const c = $('#conn'); c.textContent = 'reconnecting…'; c.classList.add('off');
  if (S.screen !== 'menu') { toast('Lost connection to the server 😢', true); S.game = null; setScreen('menu'); }
});
socket.on('hello', (d) => {
  S.categories = d.categories;
  S.games = d.games;
  renderGameList(S.games, joinGame);
  initSettingsForm();
});
socket.on('games', (g) => { S.games = g; if (S.screen === 'menu') renderGameList(g, joinGame); });

socket.on('gameState', (g) => {
  S.game = g;
  for (const p of g.players) {
    const rec = S.players.get(p.id);
    if (rec) { rec.score = p.score; rec.name = p.name; }
  }
  if (g.phase === 'lobby') {
    if (S.screen !== 'waiting') setScreen('waiting');
    renderWaiting(g, S.myId);
    showSettings(g);
  } else if (S.screen === 'game') {
    $('#goLobbyBtn').classList.toggle('hidden', g.hostId !== S.myId);
  }
});

socket.on('backToLobby', () => {
  clearRound();
  setScreen('waiting');
  if (S.game) {
    renderWaiting(S.game, S.myId);
    showSettings(S.game);
  }
});

socket.on('notice', (d) => toast(d.text));

socket.on('roundStart', (snap) => {
  if (S.screen !== 'game') setScreen('game');
  show('roundEnd', false);
  show('gameOver', false);
  startRound(snap);
});

socket.on('phase', (d) => {
  if (!S.round) return;
  S.phase = d.phase;
  const now = performance.now();
  S.round.endsAt = now + d.endsIn;
  S.round.taggerFreeAt = now + d.taggerFreeIn;
  if (d.phase === 'playing') {
    $('#countdown').classList.add('hidden');
    if (isTagger() && d.taggerFreeIn > 300) {
      banner(`<span class="big">Runners are hiding…</span>You can chase in a moment!`, 'tagger', Math.min(2500, d.taggerFreeIn));
    } else {
      banner(`<span class="big">GO! 🏁</span>`, isTagger() ? 'tagger' : '', 1100);
    }
    sfx.go();
  }
});

socket.on('t', (d) => {
  if (!S.round) return;
  const now = performance.now();
  S.round.endsAt = now + d.e;
  S.round.pulseAt = d.pi >= 0 ? now + d.pi : 0;
  S.round.taggerFreeAt = now + d.tf;
  for (const [id, x, z, ry, flags, house, blink, dashCd, speedLeft, shieldLeft, hideLeft] of d.p) {
    const p = S.players.get(id);
    if (!p) continue;
    p.flags = flags;
    if (id !== S.myId) p.house = house; // our own house is computed locally (more up to date)
    p.blink = blink;
    p.dashCd = dashCd;
    p.speedLeft = speedLeft;
    p.shieldLeft = shieldLeft;
    p.hideLeft = hideLeft;
    p.char.setFlags(flags);
    if (id !== S.myId) {
      p.tx = x; p.tz = z; p.try = ry; p.moving = !!(flags & 1);
      if (Math.hypot(p.x - x, p.z - z) > 8) { p.x = x; p.z = z; }
    }
  }
});

socket.on('tp', (d) => {
  const me = S.me;
  if (!me) return;
  if (Math.hypot(me.x - d.x, me.z - d.z) > 6) S.snapCam = true;
  me.x = d.x; me.z = d.z; me.tpSeq = d.s; me.vx = 0; me.vz = 0;
  const p = S.players.get(S.myId);
  if (p) { p.x = d.x; p.z = d.z; }
  sendMove(true);
});

socket.on('scores', (list) => {
  for (const s of list) { const p = S.players.get(s.id); if (p) { p.score = s.score; p.roundScore = s.roundScore; } }
  refreshScoreboard();
});

socket.on('playerJoined', (p) => {
  if (!S.round || S.players.has(p.id)) return;
  addPlayer(p);
  feed(`👋 <b>${esc(p.name)}</b> joined the game`);
  refreshScoreboard();
});
socket.on('playerLeft', (d) => {
  const p = S.players.get(d.id);
  if (p) { p.char.dispose(); S.players.delete(d.id); }
  if (S.screen === 'game') feed(`🚪 <b>${esc(d.name)}</b> left`);
  refreshScoreboard();
});

socket.on('wordTaken', (d) => {
  const w = S.words.get(d.id);
  if (w) { w.collect(); S.words.delete(d.id); S.dyingItems.push(w); }
  const p = S.players.get(d.by);
  if (d.by === S.myId) {
    const pos = screenPos(S.me.x, S.me.y + 2.4, S.me.z);
    popup(`${d.pts >= 0 ? '+' : ''}${d.pts} ${d.text} ${d.correct ? '✓' : '✗'}${d.bonus ? ' 🔥 3 in a row!' : ''}`, pos.x, pos.y, d.correct);
    if (d.correct) sfx.correct(); else sfx.wrong();
    effects.burst(S.me.x, S.me.y + 1.5, S.me.z, d.correct ? 0x2bd47e : 0xff5d6c, d.correct ? 16 : 10);
  } else if (p) {
    effects.burst(p.x, p.y + 1.5, p.z, d.correct ? 0x2bd47e : 0xff5d6c, 8, 3);
  }
});
socket.on('wordSpawn', (d) => addWord(d));

socket.on('powerupTaken', (d) => {
  const u = S.powerups.get(d.id);
  if (u) { u.collect(); S.powerups.delete(d.id); S.dyingItems.push(u); }
  const info = POWERUP_INFO[d.type];
  if (d.by === S.myId) {
    sfx.powerup();
    const pos = screenPos(S.me.x, S.me.y + 2.4, S.me.z);
    popup(`${info.emoji} ${info.label}!`, pos.x, pos.y, true);
    if (d.type === 'blink') toast(`✨ Blink ready! Press ${isTouch ? 'the ✨ button' : 'F'} to teleport forward.`);
    if (d.type === 'blink') { const me = S.players.get(S.myId); if (me) me.blink = Math.min(PHYS.maxBlink, (me.blink || 0) + 1); }
  }
});
socket.on('powerupSpawn', (d) => addPowerup(d));

socket.on('tagged', (d) => {
  const victim = S.players.get(d.id);
  const tagger = S.players.get(d.by);
  effects.burst(d.from.x, 1.2, d.from.z, victim ? new THREE.Color(victim.color).getHex() : 0xffffff, 22, 6);
  effects.wave(d.from.x, d.from.z, 0xff3b4f, 6, 0.6);
  if (victim && d.id !== S.myId) { victim.x = victim.tx = d.to.x; victim.z = victim.tz = d.to.z; }
  if (d.id === S.myId) {
    sfx.tagged();
    banner(`<span class="big">Tagged! 💥</span>−${d.penalty} points · you respawned somewhere new`, 'tagger', 2200);
    effects.wave(d.to.x, d.to.z, 0xffffff, 5, 0.8);
  } else if (d.by === S.myId) {
    sfx.tag();
    effects.floatText(`+${d.bonus} TAG!`, d.from.x, 3, d.from.z, '#ff3b4f');
  }
  feed(`🏷️ <b style="color:${esc(tagger?.color)}">${esc(tagger?.name)}</b> tagged <b style="color:${esc(victim?.color)}">${esc(victim?.name)}</b>!`);
});

socket.on('fx', (d) => {
  const p = S.players.get(d.id);
  if (d.type === 'dash' && p && d.id !== S.myId) effects.wave(p.x, p.z, 0xffffff, 2.5, 0.4);
  if (d.type === 'blink') {
    effects.burst(d.from.x, 1, d.from.z, 0xb07cff, 14, 4);
    effects.burst(d.to.x, 1, d.to.z, 0xb07cff, 14, 4);
    if (p && d.id !== S.myId) { p.x = p.tx = d.to.x; p.z = p.tz = d.to.z; }
  }
  if (d.type === 'shieldBlock') {
    if (p) effects.wave(p.x, p.z, 0x48b9ff, 5, 0.7);
    if (d.id === S.myId || d.by === S.myId) sfx.shield();
    if (d.id === S.myId) banner('<span class="big">🛡️ Blocked!</span>Your shield saved you – run!', '', 1600);
    if (d.by === S.myId) banner('<span class="big">🛡️ Shielded!</span>That runner had a shield', 'tagger', 1400);
  }
});

socket.on('pulse', (d) => {
  if (!S.me) return;
  sfx.pulse();
  effects.wave(S.me.x, S.me.z, 0xff3b4f, 40, 1.4);
  const targets = d.targets.map((t) => {
    const p = S.players.get(t.id);
    return { ...t, name: p ? p.name : '?', color: p ? p.color : '#ffffff' };
  });
  effects.showArrows(targets, d.duration);
  for (const t of targets) {
    effects.beam(t.x, t.z, new THREE.Color(t.color).getHex(), d.duration / 1000);
    minimap.ping(t.x, t.z, t.color, d.duration);
  }
  const hidden = targets.filter((t) => t.hidden).length;
  feed(`📡 Reveal pulse! ${targets.length} runner${targets.length === 1 ? '' : 's'} located${hidden ? ` (${hidden} hiding in houses)` : ''}`);
});
socket.on('pulseNotice', (d) => {
  sfx.pulse();
  effects.wave(d.from.x, d.from.z, 0xff3b4f, 45, 1.6);
  const f = $('#pulseFlash');
  f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  feed('📡 <b>Reveal pulse!</b> The tagger can see where you are!');
});

socket.on('roundEnd', (d) => {
  S.phase = 'roundEnd';
  S.roundEndData = d;
  S.roundEndAt = performance.now() + d.nextIn;
  sfx.roundEnd();
  hideBanner();
  renderRoundEnd(d, S.myId);
  show('roundEnd', true);
  effects.clearArrows();
});

socket.on('gameOver', (d) => {
  S.phase = 'gameOver';
  show('roundEnd', false);
  renderGameOver(d, S.myId, S.game && S.game.hostId === S.myId);
  show('gameOver', true);
  sfx.roundEnd();
});

// ====================================================================== round setup
S.dyingItems = [];

function clearRound() {
  for (const p of S.players.values()) p.char.dispose();
  S.players.clear();
  for (const w of S.words.values()) w.dispose();
  S.words.clear();
  for (const u of S.powerups.values()) u.dispose();
  S.powerups.clear();
  for (const it of S.dyingItems) it.dispose();
  S.dyingItems = [];
  effects.clear();
  S.round = null;
  S.me = null;
  S.phase = 'lobby';
  hideBanner();
  $('#countdown').classList.add('hidden');
}

function addPlayer(p) {
  const char = new Character({ color: p.color, avatar: p.avatar, name: p.id === S.myId ? '' : p.name });
  scene.add(char.group);
  const rec = {
    id: p.id, name: p.name, color: p.color, avatar: p.avatar, score: p.score || 0, roundScore: 0,
    x: p.x, z: p.z, y: groundHeight(S.map, p.x, p.z), ry: p.ry || 0, tx: p.x, tz: p.z, try: p.ry || 0,
    flags: 0, house: -1, blink: 0, dashCd: 0, speedLeft: 0, shieldLeft: 0, moving: false, char,
  };
  char.group.position.set(rec.x, rec.y, rec.z);
  S.players.set(p.id, rec);
  return rec;
}

function addWord(w) {
  if (S.words.has(w.id) || !S.map) return;
  const item = new WordItem(w, groundHeight(S.map, w.x, w.z));
  scene.add(item.group);
  S.words.set(w.id, item);
}
function addPowerup(u) {
  if (S.powerups.has(u.id) || !S.map) return;
  const item = new PowerupItem(u, groundHeight(S.map, u.x, u.z));
  scene.add(item.group);
  S.powerups.set(u.id, item);
}

function startRound(snap) {
  clearRound();
  setMap(snap.mapSize, snap.mapSeed);
  const now = performance.now();
  S.round = {
    number: snap.round, total: snap.totalRounds, taggerId: snap.taggerId, category: snap.category, rules: snap.rules,
    playingAt: now + snap.playingIn, endsAt: now + snap.endsIn, taggerFreeAt: now + snap.taggerFreeIn, pulseAt: now + snap.pulseIn,
    lastCount: null,
  };
  S.phase = snap.phase;
  for (const p of snap.players) addPlayer(p);
  for (const p of S.players.values()) p.char.setTagger(p.id === snap.taggerId);
  for (const w of snap.words) addWord(w);
  for (const u of snap.powerups) addPowerup(u);
  S.me = {
    x: snap.you.x, z: snap.you.z, y: groundHeight(S.map, snap.you.x, snap.you.z), ry: snap.you.ry || 0, vx: 0, vz: 0,
    tpSeq: snap.you.tpSeq, dashUntil: 0, dashReadyAt: 0, lastSend: 0, lastSent: '',
  };
  // face the camera roughly the same way as the character
  input.camYaw = S.me.ry + Math.PI;
  S.snapCam = true;

  $('#hudRound').textContent = `Round ${snap.round}/${snap.totalRounds}`;
  $('#hudCat').textContent = `${snap.category.emoji} ${snap.category.name}`;
  $('#hudCat').title = snap.category.hint || '';
  refreshScoreboard();
  const tagger = S.players.get(snap.taggerId);
  if (snap.phase === 'countdown') {
    if (isTagger()) {
      banner(`<span class="big">🎯 You're the TAGGER!</span>Catch runners (+${snap.rules.ptsTag}) and grab ${esc(snap.category.name)} words.<br><b>${isTouch ? 'Tap 🐾' : 'Shift'}</b> to pounce when you're close. A pulse shows you every runner every ${snap.rules.pulseInterval}s.`, 'tagger', 3400);
    } else {
      banner(`<span class="big">🏃 Run from ${esc(tagger ? tagger.name : 'the tagger')}!</span>Collect words about <b>${esc(snap.category.emoji)} ${esc(snap.category.name)}</b> · <i>${esc(snap.category.hint || '')}</i><br>Hide in houses – but watch out for reveal pulses!`, '', 3400);
    }
  }
  if (snap.round === 1) {
    $('#keysHint').classList.remove('hidden');
    clearTimeout(S.hintTimer);
    S.hintTimer = setTimeout(() => $('#keysHint').classList.add('hidden'), 30000);
  }
  $('#abDash .ab-icon').textContent = isTagger() ? '🐾' : '💨';
  $('#abDash').title = isTagger() ? 'Pounce' : 'Dash';
  $('#tDash').innerHTML = isTagger() ? '🐾<small>pounce</small>' : '💨<small>dash</small>';
}

function isTagger() { return S.round && S.round.taggerId === S.myId; }

function refreshScoreboard() {
  if (!S.round) return;
  renderScoreboard([...S.players.values()], S.myId, S.round.taggerId);
}

function screenPos(x, y, z) {
  const v = new THREE.Vector3(x, y, z).project(camera);
  return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
}

// ====================================================================== local player control
input.onDash = () => {
  const me = S.me;
  if (!me || S.phase !== 'playing' || isFrozen()) return;
  const now = performance.now();
  if (now < me.dashReadyAt) return;
  const a = ability(S.round.rules, isTagger());
  me.dashUntil = now + a.time * 1000;
  me.dashReadyAt = now + a.cooldown * 1000;
  socket.emit('dash');
  sfx.dash();
  effects.wave(me.x, me.z, isTagger() ? 0xff3b4f : 0xffffff, 3, 0.4);
};

input.onBlink = () => {
  const me = S.me;
  const p = S.players.get(S.myId);
  if (!me || !p || S.phase !== 'playing' || isFrozen()) return;
  if (!p.blink) { toast('No blink charges – find a ✨ power-up!'); return; }
  const dx = Math.sin(me.ry), dz = Math.cos(me.ry);
  for (let d = ability(S.round.rules, isTagger()).blink; d >= 1; d -= 0.5) {
    const x = me.x + dx * d, z = me.z + dz * d;
    if (Math.abs(x) < S.map.half - 1 && Math.abs(z) < S.map.half - 1 && isFree(S.map, x, z, 0.5)) {
      effects.burst(me.x, me.y + 1, me.z, 0xb07cff, 16, 4);
      socket.emit('blink', { x, z, s: me.tpSeq });
      me.x = x; me.z = z;
      p.blink--;
      sfx.blink();
      effects.burst(x, me.y + 1, z, 0xb07cff, 16, 4);
      return;
    }
  }
};

function isFrozen() {
  if (!S.round || S.phase !== 'playing') return true;
  return isTagger() && performance.now() < S.round.taggerFreeAt;
}

function updateLocal(dt) {
  const me = S.me;
  const rec = S.players.get(S.myId);
  if (!me || !rec) return;
  const now = performance.now();
  const frozen = isFrozen();
  const mv = input.moveVector();
  let speed = PHYS.baseSpeed;
  if (isTagger()) speed *= 1 + S.round.rules.taggerSpeed / 100;
  const abil = ability(S.round.rules, isTagger());
  if (rec.flags & 8) speed *= abil.boost;
  const dashing = now < me.dashUntil;
  let dirX = mv.x, dirZ = mv.z, mag = mv.mag;
  if (dashing) {
    speed *= abil.mult;
    if (mag < 0.1) { dirX = Math.sin(me.ry); dirZ = Math.cos(me.ry); mag = 1; }
  }
  if (frozen) mag = 0;
  const tvx = dirX * speed * mag, tvz = dirZ * speed * mag;
  const acc = Math.min(1, dt * (dashing ? 20 : 12));
  me.vx += (tvx - me.vx) * acc;
  me.vz += (tvz - me.vz) * acc;
  // sub-step so fast movement (dash + speed boost, or low frame rates) can't tunnel through walls
  const steps = Math.max(1, Math.ceil(Math.hypot(me.vx, me.vz) * dt / 0.3));
  let rx = me.x, rz = me.z;
  for (let i = 0; i < steps; i++) [rx, rz] = resolveCollision(S.map, rx + me.vx * dt / steps, rz + me.vz * dt / steps, PLAYER_R);
  // kill velocity going into walls so we slide nicely
  if (dt > 0) { me.vx = (rx - me.x) / dt; me.vz = (rz - me.z) / dt; }
  me.x = rx; me.z = rz;
  const v = Math.hypot(me.vx, me.vz);
  if (mag > 0.1) me.ry = lerpAngle(me.ry, Math.atan2(dirX, dirZ), Math.min(1, dt * 14));
  me.y += (groundHeight(S.map, me.x, me.z) - me.y) * Math.min(1, dt * 12);
  rec.x = me.x; rec.z = me.z; rec.y = me.y; rec.ry = me.ry;
  rec.house = houseAt(S.map, me.x, me.z);
  rec.char.group.position.set(me.x, me.y, me.z);
  rec.char.group.rotation.y = me.ry;
  rec.char.animate(dt, Math.min(1.3, v / PHYS.baseSpeed), now / 1000);
  sendMove(false, v > 0.3);
}

function sendMove(force = false, moving = false) {
  const me = S.me;
  if (!me || !S.round) return;
  const now = performance.now();
  if (!force && now - me.lastSend < 66) return;
  const key = `${me.x.toFixed(2)},${me.z.toFixed(2)},${me.ry.toFixed(2)},${moving}`;
  if (!force && key === me.lastSent && now - me.lastSend < 500) return;
  me.lastSend = now;
  me.lastSent = key;
  socket.emit('m', { x: +me.x.toFixed(2), z: +me.z.toFixed(2), r: +me.ry.toFixed(2), m: moving ? 1 : 0, s: me.tpSeq });
}

function updateRemote(dt, t) {
  const myHouse = S.me ? houseAt(S.map, S.me.x, S.me.z) : -1;
  for (const p of S.players.values()) {
    if (p.id === S.myId) continue;
    const k = Math.min(1, dt * 12);
    const ox = p.x, oz = p.z;
    p.x += (p.tx - p.x) * k;
    p.z += (p.tz - p.z) * k;
    p.ry = lerpAngle(p.ry, p.try, k);
    p.y += (groundHeight(S.map, p.x, p.z) - p.y) * k;
    const sp = dt > 0 ? Math.hypot(p.x - ox, p.z - oz) / dt : 0;
    p.char.group.position.set(p.x, p.y, p.z);
    p.char.group.rotation.y = p.ry;
    p.char.animate(dt, p.moving ? Math.min(1.3, sp / PHYS.baseSpeed) : 0, t);
    // hidden runners (flag 32, decided by the server) can't be seen by the tagger, unless they share a house
    const hidden = isTagger() && (p.flags & 32) && p.house !== myHouse;
    p.char.setVisible(!hidden);
  }
}

// ====================================================================== HUD
function fmtTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function updateHud() {
  if (!S.round) return;
  const now = performance.now();
  const r = S.round;
  const timer = $('#hudTimer');
  if (S.phase === 'countdown') {
    const left = r.playingAt - now;
    timer.textContent = fmtTime(r.endsAt - r.playingAt);
    const n = Math.ceil(left / 1000);
    const cd = $('#countdown');
    if (n > 0 && n <= 3) {
      cd.classList.remove('hidden');
      if (cd.textContent !== String(n)) { cd.textContent = String(n); sfx.tick(); }
    }
  } else {
    timer.textContent = fmtTime(r.endsAt - now);
    timer.classList.toggle('low', S.phase === 'playing' && r.endsAt - now < 10500);
  }
  const me = S.players.get(S.myId);
  const role = $('#hudRole');
  if (isTagger()) {
    role.className = 'hud-role tagger';
    const wait = r.taggerFreeAt - now;
    role.textContent = S.phase === 'playing' && wait > 0 ? `🎯 TAGGER – wait ${Math.ceil(wait / 1000)}s…` : '🎯 You are the TAGGER – catch them!';
  } else {
    const tagger = S.players.get(r.taggerId);
    role.className = 'hud-role';
    const indoors = me && me.house >= 0 && r.rules.houseHiding;
    const secs = me && me.hideLeft >= 0 ? Math.ceil(me.hideLeft / 1000) : -1;
    role.classList.toggle('spotted', !!indoors && secs === 0);
    role.innerHTML = indoors ? (secs === 0 ? '👀 Hiding time is up – the tagger can see you!' : `🏠 Hidden from the tagger${secs > 0 ? ` · ${secs}s left` : ''}`) : `🏃 Runner · avoid <b style="color:${esc(tagger?.color)}">${esc(tagger?.name || 'the tagger')}</b>`;
  }
  const pulse = $('#hudPulse');
  if (S.phase === 'playing' && r.pulseAt) {
    const s = Math.max(0, Math.ceil((r.pulseAt - now) / 1000));
    pulse.textContent = isTagger() ? `📡 Reveal pulse in ${s}s` : `📡 Tagger pulse in ${s}s`;
  } else pulse.textContent = '';

  // the screen edge glows as the tagger closes in
  const tg = S.players.get(r.taggerId);
  const close = tg && !isTagger() && S.me && S.phase === 'playing' && now > r.taggerFreeAt ? 1 - Math.min(1, Math.hypot(tg.x - S.me.x, tg.z - S.me.z) / 15) : 0;
  $('#danger').style.opacity = (close * (0.75 + 0.25 * Math.sin(now / (190 - close * 90)))).toFixed(2);

  // abilities
  if (S.me) {
    const dashLeft = Math.max(0, S.me.dashReadyAt - now);
    const frac = dashLeft / (ability(r.rules, isTagger()).cooldown * 1000);
    $('#abDash .ab-cd').style.transform = `scaleY(${Math.min(1, frac)})`;
    $('#abDash .ab-key').textContent = isTouch ? 'dash' : 'Shift';
    $('#abBlink .ab-key').textContent = isTouch ? 'blink' : 'F';
    const blink = me ? me.blink : 0;
    $('#abBlink .ab-count').textContent = blink;
    $('#abBlink').classList.toggle('off', !blink);
    $('#tBlink').style.opacity = blink ? 1 : 0.45;
    $('#tDash').style.opacity = dashLeft > 0 ? 0.45 : 1;
    const eff = [];
    if (me && me.speedLeft > 0) eff.push(`<div class="effect">⚡ ${Math.ceil(me.speedLeft / 1000)}s</div>`);
    if (me && me.shieldLeft > 0) eff.push(`<div class="effect">🛡️ ${Math.ceil(me.shieldLeft / 1000)}s</div>`);
    const html = eff.join('');
    const effEl = $('#effects');
    if (effEl.innerHTML !== html) effEl.innerHTML = html;
  }
  if (S.phase === 'roundEnd' && S.roundEndData) {
    const d = S.roundEndData;
    const s = Math.max(0, Math.ceil((S.roundEndAt - now) / 1000));
    const next = d.nextTaggerId ? S.players.get(d.nextTaggerId) : null;
    $('#reNext').innerHTML = d.final ? `Final results in ${s}s…`
      : `Next round in ${s}s · next tagger: <b style="color:${esc(next?.color)}">${esc(next?.name || '?')}</b>${d.nextTaggerId === S.myId ? ' (that\'s you! 🎯)' : ''}`;
  }
}

function drawMinimap() {
  if (!S.round || !S.me) return;
  const tagger = isTagger();
  const players = [];
  for (const p of S.players.values()) {
    if (p.id === S.myId) continue;
    const isT = p.id === S.round.taggerId;
    // the tagger only sees nearby runners who aren't hiding indoors (pulses reveal the rest)
    if (tagger && (!p.char.group.visible || Math.hypot(p.x - S.me.x, p.z - S.me.z) > 30)) continue;
    players.push({ x: p.x, z: p.z, color: p.color, isTagger: isT });
  }
  minimap.draw({
    x: S.me.x, z: S.me.z, yaw: input.camYaw, heading: S.me.ry, meColor: S.players.get(S.myId)?.color || '#fff',
    players, powerups: [...S.powerups.values()].map((u) => ({ x: u.group.position.x, z: u.group.position.z, type: u.type })),
  });
}

// ====================================================================== camera
const camTarget = new THREE.Vector3();
let menuAngle = 0;
function updateCamera(dt) {
  if (S.screen === 'game' && S.me) {
    camTarget.set(S.me.x, S.me.y + 1.2, S.me.z);
    const d = input.zoom, p = input.camPitch, y = input.camYaw;
    const want = new THREE.Vector3(
      camTarget.x + Math.sin(y) * Math.cos(p) * d,
      camTarget.y + Math.sin(p) * d,
      camTarget.z + Math.cos(y) * Math.cos(p) * d,
    );
    if (S.snapCam) { camera.position.copy(want); S.snapCam = false; } else camera.position.lerp(want, Math.min(1, dt * 8));
    camera.lookAt(camTarget);
  } else {
    menuAngle += dt * 0.06;
    camTarget.set(0, 0, 0);
    camera.position.set(Math.sin(menuAngle) * 46, 30, Math.cos(menuAngle) * 46);
    camera.lookAt(0, 0, 0);
  }
  sun.position.set(camTarget.x + 28, 48, camTarget.z + 18);
  sun.target.position.copy(camTarget);
}

// ====================================================================== main loop
const timer = new THREE.Timer();
function frame(ts) {
  requestAnimationFrame(frame);
  timer.update(ts);
  const real = timer.getDelta();
  const dt = Math.min(0.1, real);
  const t = timer.getElapsed();
  uTime.value = t;
  quality.frame(real);
  input.update(dt);
  if (S.screen === 'game' && S.round) {
    updateLocal(dt);
    updateRemote(dt, t);
    updateHud();
    drawMinimap();
  } else if (S.npcs.length) {
    updateNpcs(dt, t);
  }
  updateCamera(dt);
  for (const w of S.words.values()) w.update(dt, t, camera.position);
  for (const u of S.powerups.values()) u.update(dt, t);
  S.dyingItems = S.dyingItems.filter((it) => { const alive = it.update(dt, t, camera.position); if (!alive) it.dispose(); return alive; });
  const me = S.players.get(S.myId);
  effects.update(dt, t, me ? new THREE.Vector3(me.x, me.y, me.z) : camTarget);
  sky.position.copy(camera.position);
  for (const list of [S.players.values(), S.npcs]) for (const p of list) p.char.setDetail(camera.position.distanceTo(p.char.group.position));
  if (S.world) {
    const insideId = S.screen === 'game' && S.me ? houseAt(S.map, S.me.x, S.me.z) : -1;
    updateHouseFading(S.world.houses, insideId, camera.position, camTarget, dt);
  }
  if (shadowEvery > 1) renderer.shadowMap.needsUpdate = frameNo++ % shadowEvery === 0;
  if (tiltShift) composer.render(); else renderer.render(scene, camera);
  preview.render(dt, t);
}

function lerpAngle(a, b, k) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

// ====================================================================== camera controls
input.onResetCamera = () => { if (S.me) input.camYaw = S.me.ry + Math.PI; };
input.onViewChange = (v) => toast(`🎥 Camera: ${v.name}`);
input.bindCameraButtons({
  '#camLeft': () => input.rotate(0.06),
  '#camRight': () => input.rotate(-0.06),
  '#camIn': () => input.zoomBy(-0.6),
  '#camOut': () => input.zoomBy(0.6),
  '#camUp': () => input.tilt(0.035),
  '#camDown': () => input.tilt(-0.035),
  '#camView': () => input.cycleView(),
  '#camReset': () => input.onResetCamera(),
});
addEventListener('keydown', (e) => {
  if (e.code === 'KeyH' && S.screen === 'game' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) $('#keysHint').classList.toggle('hidden');
});
for (const b of document.querySelectorAll('#hud .hud-btns button')) b.addEventListener('click', () => b.blur());

// ====================================================================== boot
if (new URLSearchParams(location.search).has('debug')) window.__wc = { S, input, effects, camera, renderer, scene, sun, quality, Character };
input.bindTouchControls($('#stick'), $('#tDash'), $('#tBlink'));
(async () => {
  try { await Promise.race([document.fonts.load('600 40px Fredoka'), new Promise((r) => setTimeout(r, 1500))]); } catch { /* ignore */ }
  initMenu();
  setScreen('menu');
  $('#loading').remove();
  frame();
})();
