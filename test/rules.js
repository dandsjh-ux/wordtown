// Rule tests: drives the Game class directly with a hand-operated clock (no network, runs instantly).
let clock = 1e12;
Date.now = () => clock;
globalThis.setTimeout = () => 0;
const { Game } = await import('../server/game.js');
const { CATEGORIES, CATEGORY_NAMES } = await import('../server/words.js');
const { isFree, generateMap } = await import('../shared/map.js');
const { recommendedSettings, isRecommended, defaultSettings, sanitizeSettings } = await import('../shared/settings.js');

let failed = 0, total = 0;
const check = (name, ok) => { total++; if (!ok) failed++; console.log(`${ok ? '✅' : '❌'} ${name}`); };

function setup(settings = {}, n = 3) {
  const chan = { emit() {}, except: () => chan };
  const game = new Game({ io: { to: () => chan }, broadcastList() {}, deleteGame() {} }, { id: 'T', name: 't', hostId: 'p0', settings });
  clearInterval(game.interval);
  for (let i = 0; i < n; i++) game.addPlayer({ id: `p${i}`, data: {}, join() {}, leave() {}, emit() {} }, { name: `p${i}`, color: '#ffffff', avatar: 'bear' });
  return game;
}
function play(game) {
  const r = game.start('p0');
  if (!r.ok) throw new Error(r.error);
  clock += 3600; game.tick();
  clock += game.settings.headStart * 1000;
  const tagger = game.players.get(game.round.taggerId);
  return { tagger, runner: [...game.players.values()].find((p) => p !== tagger) };
}
const clearItems = (game) => { for (const i of [...game.round.words.values(), ...game.round.powerups.values()]) { i.active = false; i.respawnAt = Infinity; } };
const give = (game, p, correct) => { const w = [...game.round.words.values()][0]; Object.assign(w, { active: true, correct, x: p.x, z: p.z }); const before = p.score; game.checkPickups(clock); w.respawnAt = Infinity; return p.score - before; };
const words = (...w) => w.join(', ');

// ---- categories ----
{
  const custom = Array.from({ length: 14 }, (_, i) => ({ name: `Cat ${i}`, words: 'a, b, c, d, e' }));
  const s = sanitizeSettings({ customCategories: custom, disabledCategories: ['Sports', 'nope', 7] }, CATEGORY_NAMES);
  check('custom categories are capped at 10', s.customCategories.length === 10);
  check('only real categories can be switched off', s.disabledCategories.join() === 'Sports');
  check('bad category data is ignored', sanitizeSettings({ customCategories: 'x', disabledCategories: null }, CATEGORY_NAMES).customCategories.length === 0
    && sanitizeSettings({ customCategories: [null, 5, { name: 3 }] }, CATEGORY_NAMES).customCategories[0].name === '');
}
{
  const g = setup({ disabledCategories: CATEGORY_NAMES });
  check('cannot start with every category off', !g.start('p0').ok);
  g.updateSettings('p0', { customCategories: [{ name: 'Sea', words: 'crab, eel' }] });
  check('cannot start with a custom category under 5 words', /at least 5/.test(g.start('p0').error));
  g.updateSettings('p0', { customCategories: [{ name: ' ', words: 'a,b,c,d,e' }] });
  check('cannot start with an unnamed category', /name/.test(g.start('p0').error));
  g.updateSettings('p0', { customCategories: [{ name: 'Sea', words: 'crab, eel', on: false }], disabledCategories: [] });
  check('a switched-off custom category does not block the start', g.start('p0').ok);
}
{
  const g = setup({ disabledCategories: CATEGORY_NAMES.filter((n) => n !== 'Sports'), customCategories: [{ name: 'Sea', words: words('crab', 'eel', 'squid', 'clam', 'prawn') }, { name: 'Off', words: 'q,w,e,r,t', on: false }] });
  const seen = [];
  for (let i = 0; i < 40; i++) seen.push(g.chooseCategory().name);
  check('only active categories are played', new Set(seen).size === 2 && seen.includes('Sea') && seen.includes('Sports'));
  check('categories never repeat back to back', seen.every((n, i) => !i || n !== seen[i - 1]));
}
{
  const g = setup({ disabledCategories: CATEGORY_NAMES, customCategories: [{ name: 'Sea', words: words('crab', 'eel', 'squid', 'clam', 'prawn', 'Netball'), decoys: words('lion', 'tiger', 'zebra', 'horse', 'goat', 'crab') }] });
  play(g);
  const w = [...g.round.words.values()];
  check('host decoys are the only decoys used, minus any word that fits', new Set(w.filter((x) => !x.correct).map((x) => x.text)).size === 5 && !w.some((x) => !x.correct && x.text === 'crab'));
  g.settings.customCategories[0].decoys = '';
  const pool = g.decoyWords(g.activeCategories()[0]);
  check('without decoys, built-in words fill in and never clash', pool.length > 300 && !pool.some((x) => x.toLowerCase() === 'netball'));
  const own = CATEGORIES[1];
  const same = g.decoyWords({ name: own.name.toUpperCase(), words: ['one', 'two'], custom: true });
  check('a custom category named like a built-in one never uses its words as decoys', !same.some((x) => own.words.includes(x)));
}

// ---- blink ----
{
  const g = setup({ runnerBlink: 12, taggerBlink: 6 });
  const { tagger, runner } = play(g);
  const jump = (p, dist) => {
    for (let a = 0; a < 6.28; a += 0.1) {
      const x = p.x + Math.cos(a) * dist, z = p.z + Math.sin(a) * dist;
      if (!isFree(g.map, x, z, 0.5)) continue;
      p.blink = 1; const ox = p.x, oz = p.z;
      g.onBlink(p.id, { x, z, s: p.tpSeq });
      const ok = p.x === x && p.z === z; p.x = ox; p.z = oz;
      return ok;
    }
  };
  check('runner can blink 12 units', jump(runner, 11.9) === true);
  check('tagger can blink 6 units', jump(tagger, 5.9) === true);
  check('tagger cannot blink 12 units', jump(tagger, 11.9) === false);
  check('runner cannot blink 16 units', jump(runner, 16) === false);
}

// ---- hiding, streaks, tagging, pounce ----
{
  const g = setup({ hideLimit: 4 });
  const { runner, tagger } = play(g);
  let flags;
  g.io.to = () => ({ emit: (ev, d) => { if (ev === 't') flags = d.p.find((q) => q[0] === runner.id)[4]; }, except: () => ({ emit() {} }) });
  tagger.x = tagger.z = -g.map.half + 2; runner.x = runner.z = g.map.half - 2;
  const run = (ms, house) => { runner.house = house; for (let t = 0; t < ms; t += 50) { clock += 50; g.tick(); } };
  run(2000, 0); check('runner is hidden indoors', (flags & 32) !== 0);
  run(2500, 0); check('hiding runs out after the limit', (flags & 32) === 0);
  run(3000, -1); run(1000, 0); check('hiding time recovers outside', (flags & 32) !== 0);
}
{
  const g = setup();
  const { runner, tagger } = play(g);
  clearItems(g);
  check('every third correct word earns the streak bonus', [1, 2, 3].map(() => give(g, runner, true)).join() === '10,10,15');
  give(g, runner, true); give(g, runner, true);
  check('a distractor costs points and resets the streak', give(g, runner, false) === -5 && give(g, runner, true) === 10);
  check('tagger gets half points for words and no streak bonus', [1, 2, 3].map(() => give(g, tagger, true)).join() === '5,5,5');
  const others = [...g.players.values()].filter((p) => p !== tagger);
  for (const p of others) { p.x = tagger.x; p.z = tagger.z; p.invulnUntil = 0; }
  g.checkTags(clock); g.checkTags(clock + 100);
  check('one tag at a time', tagger.stats.tags === 1);
  const v = others.find((p) => p.stats.tagged), d = Math.hypot(v.x - tagger.x, v.z - tagger.z);
  check(`tagged runner respawns a fair distance away (${d.toFixed(0)})`, d > 18 && d < 65);
  g.onDash(tagger.id); const ready = tagger.dashReadyAt;
  check('tagger can pounce, on its own longer cooldown', ready - clock === g.settings.pounceCooldown * 1000 && g.settings.pounceCooldown > g.settings.dashCooldown);
}

// ---- recommended settings ----
for (let n = 2; n <= 12; n++) {
  const rec = recommendedSettings(n), s = sanitizeSettings(rec, CATEGORY_NAMES);
  if (!Object.entries(rec).every(([k, v]) => s[k] === v) || !isRecommended(s, n) || generateMap(rec.mapSize, n).houses.length < 4) check(`recommended settings valid for ${n} players`, false);
}
check('recommended settings are valid for 2-12 players and leave categories alone', !('customCategories' in recommendedSettings(4)) && !('disabledCategories' in recommendedSettings(4)));
check('changing a rule means it is no longer "recommended"', !isRecommended({ ...defaultSettings(), ...recommendedSettings(4), taggerSpeed: 55 }, 4));

console.log(`\n${total - failed}/${total} rule checks passed`);
process.exit(failed ? 1 : 0);
