// Balance check: bots play many rounds on the real game rules with a fast-forwarded clock.
//   npm run balance                       recommended settings for 2 to 12 players
//   npm run balance -- 40 taggerSpeed=30  40 rounds each, with settings overridden
// "tagger ÷ runner" is the tagger's round score relative to the average runner. Everyone takes a
// turn as tagger, so this measures whether both roles are worth playing, not who wins overall.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';

const SIZES = [2, 3, 4, 5, 6, 7, 8, 10, 12];

if (isMainThread) {
  const args = process.argv.slice(2);
  const rounds = Number(args.find((a) => /^\d+$/.test(a))) || 30;
  const over = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => { const [k, v] = a.split('='); return [k, v === 'true' ? true : v === 'false' ? false : isNaN(v) ? v : Number(v)]; }));
  const cpus = Math.max(1, Math.min(4, os.availableParallelism() - 1));
  const jobs = [], CHUNK = 5;
  for (const n of [...SIZES].reverse()) for (let r = 0; r < rounds; r += CHUNK) jobs.push({ n, rounds: Math.min(CHUNK, rounds - r), seed: r + 1, over });
  const out = new Map(SIZES.map((n) => [n, []]));
  await Promise.all(Array.from({ length: cpus }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: 1 });
    const next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); done(); } };
    w.on('message', ({ n, res }) => { out.get(n).push(...res); next(); });
    w.on('error', fail);
    next();
  })));
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(`players  map     tagger  runner  tagger÷runner  tagger beats avg runner  tags/round  each runner tagged  hiding`);
  for (const n of SIZES) {
    const r = out.get(n), T = avg(r.map((x) => x.tagger)), R = avg(r.map((x) => x.runner));
    console.log([String(n).padEnd(8), r[0].map.padEnd(7), T.toFixed(0).padStart(6), R.toFixed(0).padStart(7), (T / R).toFixed(2).padStart(14),
      `${Math.round(100 * avg(r.map((x) => +(x.tagger > x.runner))))}%`.padStart(24), avg(r.map((x) => x.tags)).toFixed(1).padStart(11),
      `${(avg(r.map((x) => x.tags)) / (n - 1)).toFixed(1)}x`.padStart(19), `${Math.round(100 * avg(r.map((x) => x.hide)))}%`.padStart(7)].join(' '));
  }
} else {
  // ---- a clock and randomness we control ----
  let clock = 1e12;
  Date.now = () => clock;
  const { mulberry32, isFree, houseAt, resolveCollision } = await import('../shared/map.js');
  const { Game } = await import('../server/game.js');
  const { recommendedSettings, ability, PHYS } = await import('../shared/settings.js');
  const realTimeout = globalThis.setTimeout;
  globalThis.setTimeout = () => 0; // rounds are started by hand below
  const TICK = 0.05;

  parentPort.on('message', ({ n, rounds, seed, over }) => {
    Math.random = mulberry32(seed * 7919 + n);
    const res = [];
    for (let r = 0; r < rounds; r++) res.push(playRound(n, over));
    parentPort.postMessage({ n, res });
  });

  // walkable grid + A*
  function makeNav(map) {
    const S = Math.floor(map.extent), ok = new Uint8Array(S * S);
    for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) ok[i * S + j] = isFree(map, i + 0.5 - map.half, j + 0.5 - map.half, 0.5) ? 1 : 0;
    const cell = (x) => Math.max(0, Math.min(S - 1, Math.floor(x + map.half)));
    const snap = (x, z) => {
      const a = cell(x), b = cell(z);
      for (let r = 0; r < 4; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const p = a + i, q = b + j; if (p >= 0 && q >= 0 && p < S && q < S && ok[p * S + q]) return p * S + q; }
      return a * S + b;
    };
    const G = new Float32Array(S * S), from = new Int32Array(S * S), seen = new Int32Array(S * S);
    let stamp = 0;
    const pos = (c) => [Math.floor(c / S) + 0.5 - map.half, (c % S) + 0.5 - map.half];
    function path(x0, z0, x1, z1) {
      const s = snap(x0, z0), t = snap(x1, z1), ti = Math.floor(t / S), tj = t % S;
      stamp++;
      const heap = [];
      const push = (f, c) => { let i = heap.push([f, c]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };
      const h = (c) => Math.hypot(Math.floor(c / S) - ti, (c % S) - tj);
      G[s] = 0; seen[s] = stamp; from[s] = -1; push(h(s), s);
      let guard = 0;
      while (heap.length && guard++ < 6000) {
        const [, c] = pop();
        if (c === t) { const out = []; for (let k = c; k !== -1; k = from[k]) out.push(pos(k)); return out.reverse(); }
        const i = Math.floor(c / S), j = c % S;
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
          const a = i + di, b = j + dj, e = a * S + b;
          if ((!di && !dj) || a < 0 || b < 0 || a >= S || b >= S || !ok[e]) continue;
          if (di && dj && (!ok[i * S + b] || !ok[a * S + j])) continue;
          const g = G[c] + (di && dj ? 1.414 : 1);
          if (seen[e] === stamp && G[e] <= g) continue;
          seen[e] = stamp; G[e] = g; from[e] = c; push(g + h(e), e);
        }
      }
      return null;
    }
    const clear = (x, z, dx, dz, max) => { let d = 0; while (d < max && Math.abs(x + dx * (d + 1)) < map.half - 1 && Math.abs(z + dz * (d + 1)) < map.half - 1 && ok[cell(x + dx * (d + 1)) * S + cell(z + dz * (d + 1))]) d++; return d; };
    return { path, clear };
  }

  function playRound(n, over) {
    const events = new Map();
    const chan = { emit() {}, except: () => chan };
    const mgr = { io: { to: () => chan }, broadcastList() {}, deleteGame() {} };
    const settings = { ...recommendedSettings(n), maxPlayers: 12, ...over };
    const game = new Game(mgr, { id: 'SIM', name: 'sim', hostId: 'p0', settings });
    clearInterval(game.interval);
    const bots = [];
    for (let i = 0; i < n; i++) {
      const id = `p${i}`;
      const bot = { id, next: Math.random() * 0.3, path: null, heading: 0, wrong: new Map(), seen: null, skill: 0.94 + Math.random() * 0.06, alert: 6.5 + Math.random() * 5.5, busy: 0, got: 0 };
      events.set(id, bot);
      game.addPlayer({ id, data: {}, join() {}, leave() {}, emit: (ev, d) => { if (ev === 'pulse') bot.pulse = { at: clock, targets: d.targets }; } }, { name: id, color: '#fff', avatar: 'bear' });
      bots.push(bot);
    }
    const started = game.start('p0');
    if (!started.ok) throw new Error(started.error);
    const map = game.map, nav = makeNav(map), taggerId = game.round.taggerId;
    let hidden = 0, samples = 0;
    while (game.phase === 'countdown' || game.phase === 'playing') {
      clock += TICK * 1000;
      if (game.phase === 'playing') for (const b of bots) { act(b); if (b.id !== taggerId) { samples++; hidden += game.players.get(b.id).house >= 0; } }
      game.tick();
    }
    const T = game.players.get(taggerId), R = [...game.players.values()].filter((p) => p !== T);
    game.destroy();
    return { map: settings.mapSize, tagger: T.roundScore, runner: R.reduce((a, p) => a + p.roundScore, 0) / R.length, tags: T.stats.tags, hide: hidden / samples };

    function act(b) {
      const p = game.players.get(b.id), it = b.id === taggerId, r = game.round, T0 = game.players.get(taggerId);
      if (game.isFrozen(p, clock)) return;
      const threat = it ? 99 : Math.hypot(T0.x - p.x, T0.z - p.z);
      b.next -= TICK;
      if (b.next <= 0) { b.next = 0.22 + Math.random() * 0.12; think(b, p, it, r, T0, threat); }
      // follow the path
      let dx = Math.sin(b.heading), dz = Math.cos(b.heading), go = b.dir ? 1 : 0;
      if (b.path) {
        while (b.path.length && Math.hypot(b.path[0][0] - p.x, b.path[0][1] - p.z) < 0.9) b.path.shift();
        const q = b.path[Math.min(1, b.path.length - 1)] || b.goal;
        if (q) { const d = Math.hypot(q[0] - p.x, q[1] - p.z); if (d > 0.15) { dx = (q[0] - p.x) / d; dz = (q[1] - p.z) / d; go = 1; } }
      }
      b.heading = Math.atan2(dx, dz);
      let v = PHYS.baseSpeed * b.skill;
      if (it) v *= 1 + game.settings.taggerSpeed / 100;
      const ab = ability(game.settings, it);
      if (clock < p.speedUntil) v *= ab.boost;
      if (clock < p.dashUntil - 150) v *= ab.mult;
      let x = p.x, z = p.z;
      if (go) for (let k = 0; k < 4; k++) [x, z] = resolveCollision(map, x + dx * v * TICK / 4, z + dz * v * TICK / 4);
      game.onMove(b.id, { x, z, r: b.heading, m: go, s: p.tpSeq });
    }

    function blink(b, p, reach) {
      for (let d = reach; d > 2; d--) {
        const x = p.x + Math.sin(b.heading) * d, z = p.z + Math.cos(b.heading) * d;
        if (isFree(map, x, z, 0.5)) { game.onBlink(b.id, { x, z, s: p.tpSeq }); b.path = null; b.next = 0; return; }
      }
    }
    // people misjudge some words
    function wants(b, w) { if (!b.wrong.has(w.id)) b.wrong.set(w.id, Math.random() < 0.1); return w.correct !== b.wrong.get(w.id); }
    function walk(b, p, x, z) { b.goal = [x, z]; b.dir = false; b.path = nav.path(p.x, p.z, x, z); }

    function collect(b, p, avoid) {
      // reading the words nearby and deciding takes a person a moment
      if (p.words.length !== b.got) { b.got = p.words.length; b.busy = clock + 700 + Math.random() * 1300; b.path = null; b.goal = null; }
      if (clock < b.busy) return;
      let best = null, bs = Infinity;
      for (const w of items()) {
        const d = Math.hypot(w.x - p.x, w.z - p.z);
        if (d > 32) continue;
        if (w.type ? w.type === 'shield' && !avoid : !wants(b, w)) continue;
        const c = d * (w.type ? 1.1 : 1) + (avoid ? Math.max(0, 15 - Math.hypot(w.x - avoid.x, w.z - avoid.z)) * 2.5 : 0);
        if (c < bs) { bs = c; best = w; }
      }
      if (best) walk(b, p, best.x, best.z);
    }
    function items() { return [...game.round.words.values(), ...game.round.powerups.values()].filter((w) => w.active); }

    function think(b, p, it, r, T0, threat) {
      if (it) {
        let best = null, bs = Infinity;
        for (const q of game.players.values()) {
          if (q === p) continue;
          const hid = q.house >= 0 && q.house !== p.house && (!game.settings.hideLimit || q.hideUsed < game.settings.hideLimit * 1000);
          let d = Math.hypot(q.x - p.x, q.z - p.z), at = [q.x, q.z];
          if (hid || d > 24) { // out of sight: only the last pulse helps
            const t = b.pulse && clock - b.pulse.at < 10000 && b.pulse.targets.find((o) => o.id === q.id);
            if (!t) continue;
            d = Math.hypot(t.x - p.x, t.z - p.z) + 6; at = [t.x, t.z];
          }
          if (clock < q.invulnUntil) d += 15;
          if (clock < q.shieldUntil) d += 10;
          if (d < bs) { bs = d; best = at; }
        }
        if (best && bs < 70) {
          walk(b, p, ...best);
          if (bs < 5 && clock >= p.dashReadyAt) game.onDash(b.id);
          if (p.blink && bs > game.settings.taggerBlink * 0.7 && bs < game.settings.taggerBlink + 4) { b.heading = Math.atan2(best[0] - p.x, best[1] - p.z); blink(b, p, game.settings.taggerBlink); }
        } else collect(b, p, null);
        return;
      }
      const hideLeft = game.settings.hideLimit ? game.settings.hideLimit * 1000 - p.hideUsed : 1e6;
      if (p.house >= 0 && threat < 18 && threat > 4 && hideLeft > 800) { b.path = null; b.dir = false; b.goal = null; return; } // sit tight
      if (threat > b.alert || clock < p.invulnUntil - 700) { collect(b, p, T0); return; }
      if (threat > 6 && hideLeft > 4000 && game.settings.houseHiding) {
        const h = map.houses.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 9 && Math.hypot(q.x - T0.x, q.z - T0.z) > Math.hypot(q.x - p.x, q.z - p.z) + 2);
        if (h) { walk(b, p, h.x, h.z); return; }
      }
      // run: the clearest direction leading away from the tagger
      let bestA = b.heading, bs = -Infinity;
      for (let k = 0; k < 20; k++) {
        const a = k * Math.PI / 10, dx = Math.sin(a), dz = Math.cos(a), free = nav.clear(p.x, p.z, dx, dz, 9);
        const s = Math.hypot(p.x + dx * free - T0.x, p.z + dz * free - T0.z) + free * 0.5 + Math.cos(a - b.heading) * 1.2;
        if (s > bs) { bs = s; bestA = a; }
      }
      b.path = null; b.goal = null; b.heading = bestA; b.dir = true;
      if (threat < 3.2 && p.blink) blink(b, p, game.settings.runnerBlink);
      else if (threat < 5 && clock >= p.dashReadyAt && Math.random() < 0.8) game.onDash(b.id);
    }
  }
}
