// End-to-end smoke test: boots the server, connects two players and plays part of a round.
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond) => { results.push([name, !!cond]); console.log(`${cond ? '✅' : '❌'} ${name}`); };

const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((res) => srv.stdout.on('data', (d) => { if (String(d).includes('listening')) res(); }));

function client(label) {
  const s = io(URL, { transports: ['websocket'], forceNew: true });
  s.events = [];
  s.onAny((ev, data) => s.events.push([ev, data]));
  s.label = label;
  return s;
}
const emit = (s, ev, data) => new Promise((res) => (data === undefined ? s.emit(ev, res) : s.emit(ev, data, res)));
const waitFor = async (s, ev, pred = () => true, timeout = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const hit = s.events.find(([e, d]) => e === ev && pred(d));
    if (hit) return hit[1] ?? true;
    await sleep(25);
  }
  return null;
};

try {
  const health = await fetch(`${URL}/healthz`).then((r) => r.json());
  check('health endpoint', health.ok);
  const three = await fetch(`${URL}/vendor/three/build/three.module.js`);
  check('three.js served', three.ok);
  const shared = await fetch(`${URL}/shared/map.js`);
  check('shared map module served', shared.ok);

  const A = client('A'), B = client('B');
  const hello = await waitFor(A, 'hello');
  check('hello with categories', hello && hello.categories.length >= 10);

  const created = await emit(A, 'createGame', { playerName: 'Alice', color: '#ff6b6b', avatar: 'bunny', gameName: 'Test Town' });
  check('create game', created.ok);
  const list = await emit(B, 'listGames');
  check('game visible in list', list.some((g) => g.id === created.gameId && g.name === 'Test Town'));

  const tooFew = await emit(A, 'startGame');
  check('cannot start with 1 player', !tooFew.ok);

  const joined = await emit(B, 'joinGame', { gameId: created.gameId, playerName: 'Bob', color: '#54a0ff', avatar: 'bear' });
  check('join game', joined.ok);
  const notHost = await emit(B, 'startGame');
  check('non-host cannot start', !notHost.ok);

  const upd = await emit(A, 'updateSettings', { roundSeconds: 30, headStart: 0, pulseInterval: 5, pulseDuration: 2, tagImmunity: 1, taggerTurns: 1, mapSize: 'small', roundSeconds_bogus: 1, ptsCorrect: 999 });
  check('host updates settings', upd.ok);
  const gs = await waitFor(B, 'gameState', (d) => d.settings.roundSeconds === 30);
  check('settings broadcast + clamped', gs && gs.settings.ptsCorrect === 50);

  const started = await emit(A, 'startGame');
  check('start game', started.ok);
  const rsA = await waitFor(A, 'roundStart');
  const rsB = await waitFor(B, 'roundStart');
  check('both get roundStart', rsA && rsB);
  check('words spread on map', rsA.words.length > 40);
  check('power-ups on map', rsA.powerups.length > 0);
  const types = {};
  for (const u of rsA.powerups) types[u.type] = (types[u.type] || 0) + 1;
  const counts = Object.values(types);
  check(`power-up types balanced ${JSON.stringify(types)}`, counts.length === 3 && Math.max(...counts) - Math.min(...counts) <= 1);
  console.log(`   category: ${rsA.category.name}, words: ${rsA.words.length}, tagger: ${rsA.taggerId === A.id ? 'Alice' : 'Bob'}`);

  // evenness: split map into quadrants and check each has words
  const half = { small: 3 * 26 + 4 * 9 }.small / 2;
  const quad = [0, 0, 0, 0];
  for (const w of rsA.words) quad[(w.x > 0 ? 1 : 0) + (w.z > 0 ? 2 : 0)]++;
  check(`words even across quadrants ${quad}`, Math.min(...quad) > rsA.words.length / 8);
  check('words inside map', rsA.words.every((w) => Math.abs(w.x) < half && Math.abs(w.z) < half));

  const tagger = rsA.taggerId === A.id ? A : B;
  const runner = tagger === A ? B : A;
  const pos = new Map([[A, { ...rsA.you }], [B, { ...rsB.you }]]);
  const words = rsA.words.slice();

  const pha = await waitFor(A, 'phase', (d) => d.phase === 'playing', 6000);
  check('round goes to playing', pha);

  async function walkTo(s, x, z) {
    const p = pos.get(s);
    for (let i = 0; i < 400; i++) {
      const dx = x - p.x, dz = z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.2) break;
      const step = Math.min(d, 0.5);
      p.x += (dx / d) * step; p.z += (dz / d) * step;
      s.emit('m', { x: p.x, z: p.z, r: 0, m: 1, s: p.tpSeq });
      await sleep(30);
    }
  }
  // runner collects the nearest word
  const rp = pos.get(runner);
  words.sort((a, b) => Math.hypot(a.x - rp.x, a.z - rp.z) - Math.hypot(b.x - rp.x, b.z - rp.z));
  const target = words[0];
  await walkTo(runner, target.x, target.z);
  const taken = await waitFor(runner, 'wordTaken', (d) => d.id === target.id, 3000);
  check(`runner collects word "${target.text}" (${taken && (taken.correct ? 'correct' : 'distractor')}, ${taken && taken.pts} pts)`, taken && taken.by === runner.id);
  const sc = await waitFor(tagger, 'scores', () => true, 2000);
  check('scores broadcast', sc);
  const respawned = await waitFor(runner, 'wordSpawn', () => true, 9000);
  check('collected word respawns', respawned);

  // pulse arrives at tagger only
  const pulse = await waitFor(tagger, 'pulse', () => true, 7000);
  check('tagger receives reveal pulse', pulse && pulse.targets.length === 1 && pulse.targets[0].id === runner.id);
  const notice = await waitFor(runner, 'pulseNotice', () => true, 2000);
  check('runner warned about pulse', notice);
  check('runner does not get the pulse positions', !runner.events.some(([e]) => e === 'pulse'));

  // tagger chases runner
  const runnerPos = pos.get(runner);
  await walkTo(tagger, runnerPos.x, runnerPos.z);
  const tag = await waitFor(runner, 'tagged', () => true, 3000);
  check('tagger tags runner', tag && tag.by === tagger.id && tag.id === runner.id);
  const tp = await waitFor(runner, 'tp', () => true, 2000);
  check('runner respawned elsewhere', tp && Math.hypot(tp.x - runnerPos.x, tp.z - runnerPos.z) > 5);

  // dash + bogus blink
  runner.emit('dash');
  const dash = await waitFor(tagger, 'fx', (d) => d.type === 'dash', 2000);
  check('runner dash broadcast', dash);
  const tpBefore = runner.events.filter(([e]) => e === 'tp').length;
  runner.emit('blink', { x: 0, z: 0, s: tp.s });
  await sleep(200);
  check('blink without charge rejected', runner.events.filter(([e]) => e === 'tp').length > tpBefore);

  // tick payload
  const t = await waitFor(A, 't', (d) => d.p.length === 2, 2000);
  check('tick has both players', t);

  // leaving mid-game drops to lobby (min 2 players)
  await emit(B, 'leaveGame');
  const back = await waitFor(A, 'backToLobby', () => true, 3000);
  check('game returns to lobby when below 2 players', back);
  A.close(); B.close();
} catch (e) {
  console.error(e);
  results.push(['exception', false]);
} finally {
  srv.kill();
}
const failed = results.filter((r) => !r[1]);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
