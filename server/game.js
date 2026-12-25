// Word Chase - authoritative game room logic
import {
  generateMap, stratifiedCells, randomPointInCell, randomFreePoint, houseAt, isFree,
} from '../shared/map.js';
import { sanitizeSettings, parseCustomWords, categoryProblem, ability, PHYS } from '../shared/settings.js';
import { CATEGORIES, CATEGORY_NAMES, distractorPool } from './words.js';

const TICK_MS = 50;
const COUNTDOWN_MS = 3500;
const ROUND_END_MS = 9000;
const GAME_OVER_MS = 90000;

const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const r2 = (n) => Math.round(n * 100) / 100;

class Bag {
  constructor(items) { this.items = items.slice(); this.bag = []; }
  next(avoid) {
    if (!this.items.length) return '???';
    for (let tries = 0; tries < 4; tries++) {
      if (!this.bag.length) this.bag = shuffle(this.items.slice());
      const w = this.bag.pop();
      if (!avoid || !avoid.has(w) || tries === 3) return w;
    }
    return this.items[0];
  }
}

export class Game {
  constructor(manager, { id, name, hostId, settings }) {
    this.mgr = manager;
    this.io = manager.io;
    this.id = id;
    this.name = name;
    this.hostId = hostId;
    this.settings = sanitizeSettings(settings, CATEGORY_NAMES);
    this.players = new Map();
    this.order = [];
    this.phase = 'lobby';
    this.round = null;
    this.roundIndex = 0;
    this.totalRounds = 0;
    this.map = null;
    this.mapSeed = 0;
    this.usedCategories = new Set();
    this.phaseTimer = null;
    this.uid = 1;
    this.createdAt = Date.now();
    this.interval = setInterval(() => this.tick(), TICK_MS);
  }

  get room() { return `game:${this.id}`; }

  destroy() {
    clearInterval(this.interval);
    clearTimeout(this.phaseTimer);
  }

  // ---------------------------------------------------------------- lobby / info
  summary() {
    const host = this.players.get(this.hostId);
    return {
      id: this.id,
      name: this.name,
      host: host ? host.name : '?',
      players: this.players.size,
      maxPlayers: this.settings.maxPlayers,
      phase: this.phase,
      round: this.roundIndex + 1,
      totalRounds: this.totalRounds,
      joinable: this.canJoin(),
      colors: [...this.players.values()].map((p) => p.color),
    };
  }

  canJoin() {
    if (this.players.size >= this.settings.maxPlayers) return false;
    return this.phase === 'lobby' || this.settings.allowLateJoin;
  }

  publicPlayer(p) {
    return {
      id: p.id, name: p.name, color: p.color, avatar: p.avatar, score: p.score,
      isHost: p.id === this.hostId,
    };
  }

  lobbyState() {
    return {
      id: this.id,
      name: this.name,
      hostId: this.hostId,
      phase: this.phase,
      settings: this.settings,
      players: this.order.map((id) => this.publicPlayer(this.players.get(id))),
      roundIndex: this.roundIndex,
      totalRounds: this.totalRounds,
    };
  }

  emitLobby() {
    this.io.to(this.room).emit('gameState', this.lobbyState());
    this.mgr.broadcastList();
  }

  emitScores() {
    this.io.to(this.room).emit('scores', this.order.map((id) => {
      const p = this.players.get(id);
      return { id, score: p.score, roundScore: p.roundScore };
    }));
  }

  uniqueName(name) {
    const names = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    if (!names.has(name.toLowerCase())) return name;
    for (let i = 2; i < 99; i++) {
      const n = `${name.slice(0, 13)}${i}`;
      if (!names.has(n.toLowerCase())) return n;
    }
    return name;
  }

  addPlayer(socket, { name, color, avatar }) {
    const p = {
      id: socket.id, socket, name: this.uniqueName(name), color, avatar,
      score: 0, roundScore: 0,
      x: 0, z: 0, ry: 0, moving: false, house: -1, tpSeq: 0,
      speedUntil: 0, shieldUntil: 0, blink: 0, dashUntil: 0, dashReadyAt: 0, invulnUntil: 0,
      hideUsed: 0, streak: 0,
      words: [], stats: newStats(), total: newStats(), lastMoveAt: Date.now(),
    };
    this.players.set(p.id, p);
    this.order.push(p.id);
    socket.join(this.room);
    socket.data.gameId = this.id;
    if (this.phase !== 'lobby' && this.map) {
      if (this.rotation && !this.rotation.includes(p.id)) this.rotation.push(p.id);
      const [x, z] = this.farSpawn();
      p.x = x; p.z = z; p.invulnUntil = Date.now() + this.settings.tagImmunity * 1000;
      if (this.round) socket.emit('roundStart', this.roundSnapshot(p));
      if (this.phase === 'roundEnd' && this.lastRoundEnd) socket.emit('roundEnd', this.lastRoundEnd);
      if (this.phase === 'gameOver' && this.lastGameOver) socket.emit('gameOver', this.lastGameOver);
      this.io.to(this.room).emit('playerJoined', { ...this.publicPlayer(p), x: p.x, z: p.z });
    }
    this.emitLobby();
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.order = this.order.filter((x) => x !== id);
    if (this.rotation) this.rotation = this.rotation.filter((x) => x !== id);
    p.socket.leave(this.room);
    p.socket.data.gameId = null;
    if (this.players.size === 0) {
      this.mgr.deleteGame(this);
      return;
    }
    if (this.hostId === id) {
      this.hostId = this.order[0];
      this.io.to(this.room).emit('notice', { text: `${this.players.get(this.hostId).name} is now the host.` });
    }
    this.io.to(this.room).emit('playerLeft', { id, name: p.name });
    if (this.phase === 'countdown' || this.phase === 'playing' || this.phase === 'roundEnd') {
      if (this.players.size < 2) {
        this.io.to(this.room).emit('notice', { text: 'Not enough players – back to the waiting room.' });
        this.toLobby();
        return;
      }
      if (this.round && this.round.taggerId === id && this.phase !== 'roundEnd') {
        this.io.to(this.room).emit('notice', { text: `The tagger (${p.name}) left – ending this round early.` });
        this.endRound('taggerLeft');
      }
    }
    this.emitLobby();
  }

  updateSettings(byId, s) {
    if (byId !== this.hostId) return { ok: false, error: 'Only the host can change settings.' };
    this.settings = sanitizeSettings(s, CATEGORY_NAMES, this.settings);
    this.emitLobby();
    return { ok: true };
  }

  // ---------------------------------------------------------------- flow
  start(byId) {
    if (byId !== this.hostId) return { ok: false, error: 'Only the host can start the game.' };
    if (this.phase !== 'lobby') return { ok: false, error: 'The game has already started.' };
    if (this.players.size < 2) return { ok: false, error: 'You need at least 2 players to start.' };
    const problem = categoryProblem(this.settings, CATEGORY_NAMES);
    if (problem) return { ok: false, error: problem };
    this.mapSeed = Math.floor(Math.random() * 1e9);
    this.map = generateMap(this.settings.mapSize, this.mapSeed);
    for (const p of this.players.values()) { p.score = 0; p.total = newStats(); }
    this.rotation = shuffle([...this.order]);
    this.totalRounds = this.rotation.length * this.settings.taggerTurns;
    this.roundIndex = 0;
    this.usedCategories.clear();
    this.lastGameOver = null;
    this.startRound();
    return { ok: true };
  }

  toLobby() {
    clearTimeout(this.phaseTimer);
    this.phase = 'lobby';
    this.round = null;
    this.roundIndex = 0;
    this.totalRounds = 0;
    for (const p of this.players.values()) { p.score = 0; p.roundScore = 0; }
    this.io.to(this.room).emit('backToLobby');
    this.emitLobby();
  }

  // Every category the host has switched on: built-in ones plus their own
  activeCategories() {
    const s = this.settings;
    return [
      ...CATEGORIES.filter((c) => !s.disabledCategories.includes(c.name)).map((c) => ({ ...c, key: c.name })),
      ...s.customCategories.filter((c) => c.on).map((c, i) => ({
        key: `custom:${i}`, name: c.name.trim(), emoji: '📝', hint: 'A category made by your host',
        words: parseCustomWords(c.words), decoys: parseCustomWords(c.decoys), custom: true,
      })),
    ];
  }

  chooseCategory() {
    const all = this.activeCategories();
    let options = all.filter((c) => !this.usedCategories.has(c.key));
    if (!options.length) {
      // every category has been played: start again, but never the same one twice in a row
      options = all.length > 1 ? all.filter((c) => c.key !== this.lastCategory) : all;
      this.usedCategories.clear();
    }
    const c = options[Math.floor(Math.random() * options.length)];
    this.usedCategories.add(c.key);
    this.lastCategory = c.key;
    return c;
  }

  // Words that do NOT fit the category. The host's own decoys win; otherwise words come from the
  // other active categories, topped up with built-in ones when there aren't many.
  decoyWords(category) {
    const fits = new Set(category.words.map((w) => w.toLowerCase()));
    const ok = (w) => !fits.has(w.toLowerCase());
    const own = (category.decoys || []).filter(ok);
    if (own.length >= 5) return own;
    const name = category.name.toLowerCase();
    const others = this.activeCategories().filter((c) => c.name.toLowerCase() !== name);
    const pool = [...own, ...others.flatMap((c) => c.words).filter(ok)];
    if (pool.length >= 30) return pool;
    const builtIn = CATEGORY_NAMES.find((n) => n.toLowerCase() === name) || null;
    return [...new Set([...pool, ...distractorPool(builtIn, category.words)])];
  }

  startRound() {
    clearTimeout(this.phaseTimer);
    const s = this.settings;
    const map = this.map;
    // keep rotation in sync with who is actually here
    this.rotation = this.rotation.filter((id) => this.players.has(id));
    for (const id of this.order) if (!this.rotation.includes(id)) this.rotation.push(id);
    const taggerId = this.rotation[this.roundIndex % this.rotation.length];
    const category = this.chooseCategory();

    // ---- words: one per stratified cell so they cover the whole map evenly ----
    const cellSize = { low: 15, normal: 12, high: 9.5 }[s.wordDensity] || 12;
    const cells = shuffle(stratifiedCells(map, cellSize));
    const correctBag = new Bag(category.words);
    const wrongBag = new Bag(this.decoyWords(category));
    const nCorrect = Math.round(cells.length * (1 - s.distractorPct / 100));
    const words = new Map();
    const onMap = new Set();
    cells.forEach((cell, i) => {
      const pt = randomPointInCell(map, cell);
      if (!pt) return;
      const correct = i < nCorrect;
      const text = (correct ? correctBag : wrongBag).next(onMap);
      onMap.add(text);
      const w = { id: this.uid++, cell, x: r2(pt[0]), z: r2(pt[1]), text, correct, active: true, respawnAt: 0 };
      words.set(w.id, w);
    });

    // ---- power-ups: coarser stratified grid, types assigned round-robin so each type is equally common ----
    const powerups = new Map();
    const types = [];
    if (s.puSpeed) types.push('speed');
    if (s.puShield) types.push('shield');
    if (s.puBlink) types.push('blink');
    const mult = { off: 0, few: 4, normal: 3, lots: 2 }[s.powerupAmount] || 0;
    if (types.length && mult) {
      const pcells = shuffle(stratifiedCells(map, cellSize * mult, 1.1));
      const offset = Math.floor(Math.random() * types.length);
      pcells.forEach((cell, i) => {
        const pt = randomPointInCell(map, cell, Math.random, 1.1);
        if (!pt) return;
        const pu = { id: this.uid++, cell, type: types[(i + offset) % types.length], x: r2(pt[0]), z: r2(pt[1]), active: true, respawnAt: 0 };
        powerups.set(pu.id, pu);
      });
    }

    const now = Date.now();
    const playingAt = now + COUNTDOWN_MS;
    this.round = {
      taggerId, category, words, powerups, correctBag, wrongBag,
      playingAt,
      endsAt: playingAt + s.roundSeconds * 1000,
      taggerFreeAt: playingAt + s.headStart * 1000,
      nextPulseAt: playingAt + s.headStart * 1000 + s.pulseInterval * 1000,
      cellSize,
    };
    this.phase = 'countdown';

    // ---- spawn players: tagger near the middle, runners spread far away ----
    const tagger = this.players.get(taggerId);
    const [tx, tz] = randomFreePoint(map, () => 0.35 + Math.random() * 0.3, { outdoors: true });
    const placed = [[tx, tz]];
    for (const p of this.players.values()) {
      p.roundScore = 0;
      p.words = [];
      p.stats = newStats();
      p.speedUntil = 0; p.shieldUntil = 0; p.blink = 0; p.dashUntil = 0; p.dashReadyAt = 0; p.invulnUntil = 0;
      p.hideUsed = 0; p.streak = 0;
      p.tpSeq++;
      if (p === tagger) { p.x = tx; p.z = tz; } else {
        const [x, z] = this.farSpawn(placed);
        p.x = x; p.z = z;
        placed.push([x, z]);
      }
      p.house = -1;
      p.ry = Math.atan2(-p.x, -p.z);
    }
    for (const p of this.players.values()) p.socket.emit('roundStart', this.roundSnapshot(p));
    this.emitLobby();
  }

  roundSnapshot(p) {
    const r = this.round;
    const now = Date.now();
    const s = this.settings;
    return {
      round: this.roundIndex + 1,
      totalRounds: this.totalRounds,
      taggerId: r.taggerId,
      category: { name: r.category.name, emoji: r.category.emoji, hint: r.category.hint },
      mapSize: this.map.size,
      mapSeed: this.mapSeed,
      phase: this.phase,
      playingIn: r.playingAt - now,
      endsIn: r.endsAt - now,
      taggerFreeIn: r.taggerFreeAt - now,
      pulseIn: r.nextPulseAt - now,
      words: [...r.words.values()].filter((w) => w.active).map((w) => ({ id: w.id, x: w.x, z: w.z, text: w.text })),
      powerups: [...r.powerups.values()].filter((u) => u.active).map((u) => ({ id: u.id, x: u.x, z: u.z, type: u.type })),
      players: this.order.map((id) => {
        const q = this.players.get(id);
        return { ...this.publicPlayer(q), x: r2(q.x), z: r2(q.z), ry: r2(q.ry) };
      }),
      you: { id: p.id, x: p.x, z: p.z, ry: p.ry, tpSeq: p.tpSeq },
      rules: {
        taggerSpeed: s.taggerSpeed, dashCooldown: s.dashCooldown, pounceCooldown: s.pounceCooldown, pulseInterval: s.pulseInterval,
        pulseDuration: s.pulseDuration, houseHiding: s.houseHiding, powerupSeconds: s.powerupSeconds,
        hideLimit: s.hideLimit, runnerBlink: s.runnerBlink, taggerBlink: s.taggerBlink, streakBonus: s.streakBonus,
        ptsCorrect: s.ptsCorrect, ptsWrong: s.ptsWrong, ptsTagged: s.ptsTagged, ptsTag: s.ptsTag,
      },
    };
  }

  farSpawn(avoid) {
    const map = this.map;
    const pts = avoid || [];
    if (!avoid && this.round) {
      const t = this.players.get(this.round.taggerId);
      if (t) pts.push([t.x, t.z]);
    }
    // far enough to be safe, close enough that the tagger isn't left with an empty street
    const ideal = Math.min(42, map.extent * 0.4);
    let best = null, bestD = -Infinity;
    for (let i = 0; i < 24; i++) {
      const [x, z] = randomFreePoint(map, Math.random, { outdoors: true });
      let d = Infinity;
      for (const [ax, az] of pts) d = Math.min(d, (x - ax) ** 2 + (z - az) ** 2);
      d = pts.length ? -Math.abs(Math.sqrt(d) - ideal) : Math.random();
      if (d > bestD) { bestD = d; best = [x, z]; }
    }
    return best;
  }

  endRound(reason = 'time') {
    if (!this.round || this.phase === 'roundEnd' || this.phase === 'gameOver') return;
    clearTimeout(this.phaseTimer);
    this.phase = 'roundEnd';
    const isLast = this.roundIndex + 1 >= this.totalRounds;
    const rot = this.rotation.filter((id) => this.players.has(id));
    const nextTaggerId = isLast || !rot.length ? null : rot[(this.roundIndex + 1) % rot.length];
    const results = this.order.map((id) => {
      const p = this.players.get(id);
      return {
        id, name: p.name, color: p.color, avatar: p.avatar,
        roundScore: p.roundScore, score: p.score, words: p.words, stats: p.stats,
        wasTagger: id === this.round.taggerId,
      };
    }).sort((a, b) => b.roundScore - a.roundScore);
    this.lastRoundEnd = {
      reason, round: this.roundIndex + 1, totalRounds: this.totalRounds,
      category: { name: this.round.category.name, emoji: this.round.category.emoji },
      sampleWords: this.round.category.words.slice(0, 40),
      results, nextTaggerId, final: isLast, nextIn: ROUND_END_MS,
    };
    this.io.to(this.room).emit('roundEnd', this.lastRoundEnd);
    this.emitLobby();
    this.phaseTimer = setTimeout(() => {
      if (this.phase !== 'roundEnd') return;
      if (isLast) this.gameOver();
      else { this.roundIndex++; this.startRound(); }
    }, ROUND_END_MS);
  }

  gameOver() {
    this.phase = 'gameOver';
    const standings = this.order.map((id) => {
      const p = this.players.get(id);
      return { id, name: p.name, color: p.color, avatar: p.avatar, score: p.score, stats: p.total };
    }).sort((a, b) => b.score - a.score);
    this.lastGameOver = { standings, autoLobbyIn: GAME_OVER_MS };
    this.io.to(this.room).emit('gameOver', this.lastGameOver);
    this.emitLobby();
    this.phaseTimer = setTimeout(() => { if (this.phase === 'gameOver') this.toLobby(); }, GAME_OVER_MS);
  }

  backToLobby(byId) {
    if (byId !== this.hostId) return { ok: false, error: 'Only the host can do that.' };
    if (this.phase === 'lobby') return { ok: true };
    this.toLobby();
    return { ok: true };
  }

  // ---------------------------------------------------------------- player input
  isFrozen(p, now) {
    if (this.phase !== 'playing') return true;
    return p.id === this.round.taggerId && now < this.round.taggerFreeAt;
  }

  teleport(p, x, z) {
    p.x = x; p.z = z;
    p.tpSeq++;
    p.house = houseAt(this.map, x, z);
    return { x: r2(x), z: r2(z), s: p.tpSeq };
  }

  onMove(id, d) {
    const p = this.players.get(id);
    if (!p || !this.round || !d) return;
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    if (d.s !== p.tpSeq) return; // stale update from before a server teleport
    const x = Number(d.x), z = Number(d.z), ry = Number(d.r);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const now = Date.now();
    if (this.isFrozen(p, now)) {
      if ((x - p.x) ** 2 + (z - p.z) ** 2 > 0.25) p.socket.emit('tp', this.teleport(p, p.x, p.z));
      return;
    }
    // loose sanity check against teleport hacks / glitches
    const dt = Math.max(0.05, (now - p.lastMoveAt) / 1000);
    const maxD = PHYS.baseSpeed * 1.6 * PHYS.dashMult * PHYS.speedMult * dt + 3;
    p.lastMoveAt = now;
    if ((x - p.x) ** 2 + (z - p.z) ** 2 > maxD * maxD || Math.abs(x) > this.map.half || Math.abs(z) > this.map.half) {
      p.socket.emit('tp', this.teleport(p, p.x, p.z));
      return;
    }
    p.x = x; p.z = z;
    if (Number.isFinite(ry)) p.ry = ry;
    p.moving = !!d.m;
    p.house = houseAt(this.map, x, z);
  }

  onDash(id) {
    const p = this.players.get(id);
    const now = Date.now();
    if (!p || !this.round || this.phase !== 'playing') return;
    if (this.isFrozen(p, now) || now < p.dashReadyAt - 300) return;
    const a = ability(this.settings, p.id === this.round.taggerId);
    p.dashUntil = now + a.time * 1000 + 150;
    p.dashReadyAt = now + a.cooldown * 1000;
    this.io.to(this.room).emit('fx', { type: 'dash', id });
  }

  onBlink(id, d) {
    const p = this.players.get(id);
    const now = Date.now();
    if (!p || !this.round || !d) return;
    const reach = ability(this.settings, id === this.round.taggerId).blink;
    const x = Number(d.x), z = Number(d.z);
    const ok = this.phase === 'playing' && !this.isFrozen(p, now) && p.blink > 0 && d.s === p.tpSeq
      && Number.isFinite(x) && Number.isFinite(z)
      && (x - p.x) ** 2 + (z - p.z) ** 2 <= (reach + 2) ** 2
      && isFree(this.map, x, z, 0.45);
    if (!ok) {
      p.socket.emit('tp', this.teleport(p, p.x, p.z));
      return;
    }
    const from = { x: r2(p.x), z: r2(p.z) };
    p.blink--;
    p.x = x; p.z = z;
    p.house = houseAt(this.map, x, z);
    this.io.to(this.room).emit('fx', { type: 'blink', id, from, to: { x: r2(x), z: r2(z) } });
  }

  // ---------------------------------------------------------------- simulation tick
  tick() {
    if (!this.round) return;
    const now = Date.now();
    const r = this.round;
    const s = this.settings;
    if (this.phase === 'countdown' && now >= r.playingAt) {
      this.phase = 'playing';
      this.io.to(this.room).emit('phase', { phase: 'playing', endsIn: r.endsAt - now, taggerFreeIn: r.taggerFreeAt - now });
    }
    if (this.phase === 'playing') {
      if (now >= r.endsAt) { this.endRound('time'); return; }
      this.respawnItems(now);
      this.checkPickups(now);
      this.checkTags(now);
      if (now >= r.nextPulseAt) {
        r.nextPulseAt = now + s.pulseInterval * 1000;
        this.sendPulse(now);
      }
    }
    if (this.phase !== 'countdown' && this.phase !== 'playing') return;
    const ps = [];
    const limit = s.hideLimit * 1000;
    for (const p of this.players.values()) {
      let flags = 0;
      if (p.moving) flags |= 1;
      if (now < p.dashUntil) flags |= 2;
      if (now < p.shieldUntil) flags |= 4;
      if (now < p.speedUntil) flags |= 8;
      if (now < p.invulnUntil) flags |= 16;
      // hiding places wear out while you use them and recover while you are outside
      let hideLeft = -1; // -1 = no limit
      if (s.houseHiding && p.id !== r.taggerId) {
        if (this.phase === 'playing') p.hideUsed = Math.max(0, Math.min(limit, p.hideUsed + (p.house >= 0 ? TICK_MS : -TICK_MS)));
        if (limit) hideLeft = limit - p.hideUsed;
        if (p.house >= 0 && hideLeft !== 0) flags |= 32;
      }
      ps.push([p.id, r2(p.x), r2(p.z), r2(p.ry), flags, p.house, p.blink,
        Math.max(0, p.dashReadyAt - now), Math.max(0, p.speedUntil - now), Math.max(0, p.shieldUntil - now), hideLeft]);
    }
    this.io.to(this.room).emit('t', {
      p: ps,
      e: Math.max(0, r.endsAt - now),
      pi: this.phase === 'playing' ? Math.max(0, r.nextPulseAt - now) : -1,
      tf: Math.max(0, r.taggerFreeAt - now),
    });
  }

  respawnItems(now) {
    const r = this.round;
    for (const w of [...r.words.values()]) {
      if (w.active || now < w.respawnAt) continue;
      const pt = randomPointInCell(this.map, w.cell);
      if (!pt) continue;
      const onMap = new Set([...r.words.values()].filter((o) => o.active).map((o) => o.text));
      w.correct = Math.random() >= this.settings.distractorPct / 100;
      w.text = (w.correct ? r.correctBag : r.wrongBag).next(onMap);
      w.x = r2(pt[0]); w.z = r2(pt[1]);
      r.words.delete(w.id);
      w.id = this.uid++; // fresh id so stale pickups of the old word can't match
      r.words.set(w.id, w);
      w.active = true;
      this.io.to(this.room).emit('wordSpawn', { id: w.id, x: w.x, z: w.z, text: w.text });
    }
    for (const u of r.powerups.values()) {
      if (u.active || now < u.respawnAt) continue;
      const pt = randomPointInCell(this.map, u.cell, Math.random, 1.1);
      if (!pt) continue;
      u.x = r2(pt[0]); u.z = r2(pt[1]);
      u.active = true;
      this.io.to(this.room).emit('powerupSpawn', { id: u.id, x: u.x, z: u.z, type: u.type });
    }
  }

  checkPickups(now) {
    const r = this.round;
    const s = this.settings;
    const pr2 = PHYS.pickRadius ** 2;
    const ur2 = PHYS.powerRadius ** 2;
    let scoresChanged = false;
    for (const p of this.players.values()) {
      if (this.isFrozen(p, now)) continue;
      for (const w of r.words.values()) {
        if (!w.active) continue;
        if ((w.x - p.x) ** 2 + (w.z - p.z) ** 2 > pr2) continue;
        w.active = false;
        w.respawnAt = now + s.wordRespawn * 1000;
        const isTagger = p.id === r.taggerId;
        p.streak = w.correct ? p.streak + 1 : 0;
        const bonus = w.correct && !isTagger && p.streak % 3 === 0 ? s.streakBonus : 0;
        const pts = w.correct ? Math.round(s.ptsCorrect * (isTagger ? s.taggerWordPct / 100 : 1)) + bonus : -s.ptsWrong;
        p.score += pts; p.roundScore += pts;
        p.words.push({ t: w.text, c: w.correct });
        if (w.correct) { p.stats.correct++; p.total.correct++; } else { p.stats.wrong++; p.total.wrong++; }
        this.io.to(this.room).emit('wordTaken', { id: w.id, by: p.id, text: w.text, correct: w.correct, pts, bonus });
        scoresChanged = true;
      }
      for (const u of r.powerups.values()) {
        if (!u.active) continue;
        if ((u.x - p.x) ** 2 + (u.z - p.z) ** 2 > ur2) continue;
        const isTagger = p.id === r.taggerId;
        if (u.type === 'shield' && isTagger) continue; // shields are for runners
        if (u.type === 'blink' && p.blink >= PHYS.maxBlink) continue;
        u.active = false;
        u.respawnAt = now + 10000;
        const dur = s.powerupSeconds * 1000;
        if (u.type === 'speed') p.speedUntil = Math.min(Math.max(now, p.speedUntil) + dur, now + dur * 2);
        if (u.type === 'shield') p.shieldUntil = now + dur;
        if (u.type === 'blink') p.blink++;
        this.io.to(this.room).emit('powerupTaken', { id: u.id, by: p.id, type: u.type });
      }
    }
    if (scoresChanged) this.emitScores();
  }

  checkTags(now) {
    const r = this.round;
    const s = this.settings;
    const tagger = this.players.get(r.taggerId);
    if (!tagger || now < r.taggerFreeAt || now < (r.tagReadyAt || 0)) return;
    const tr2 = PHYS.tagRadius ** 2;
    for (const p of this.players.values()) {
      if (p === tagger || now < p.invulnUntil) continue;
      if ((p.x - tagger.x) ** 2 + (p.z - tagger.z) ** 2 > tr2) continue;
      if (now < p.shieldUntil) {
        p.shieldUntil = 0;
        p.invulnUntil = now + 1500;
        this.io.to(this.room).emit('fx', { type: 'shieldBlock', id: p.id, by: tagger.id });
        continue;
      }
      const from = { x: r2(p.x), z: r2(p.z) };
      p.score -= s.ptsTagged; p.roundScore -= s.ptsTagged;
      tagger.score += s.ptsTag; tagger.roundScore += s.ptsTag;
      p.stats.tagged++; p.total.tagged++;
      tagger.stats.tags++; tagger.total.tags++;
      const [x, z] = this.farSpawn();
      const tp = this.teleport(p, x, z);
      p.invulnUntil = now + s.tagImmunity * 1000;
      p.speedUntil = 0; p.dashUntil = 0;
      p.socket.emit('tp', tp);
      this.io.to(this.room).emit('tagged', {
        id: p.id, by: tagger.id, from, to: { x: tp.x, z: tp.z },
        penalty: s.ptsTagged, bonus: s.ptsTag,
      });
      this.emitScores();
      r.tagReadyAt = now + PHYS.tagPause * 1000; // no double tags on a bunched-up group
      return;
    }
  }

  sendPulse(now) {
    const r = this.round;
    const tagger = this.players.get(r.taggerId);
    if (!tagger) return;
    const targets = [];
    for (const p of this.players.values()) {
      if (p === tagger) continue;
      targets.push({ id: p.id, x: r2(p.x), z: r2(p.z), hidden: p.house >= 0 });
    }
    tagger.socket.emit('pulse', { targets, duration: this.settings.pulseDuration * 1000 });
    this.io.to(this.room).except(tagger.id).emit('pulseNotice', { from: { x: r2(tagger.x), z: r2(tagger.z) } });
  }
}

function newStats() {
  return { correct: 0, wrong: 0, tags: 0, tagged: 0 };
}
