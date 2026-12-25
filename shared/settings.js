// Word Chase - host-customisable game settings (shared by server + client)

export const SETTINGS_SCHEMA = [
  // --- Rounds ---
  { key: 'roundSeconds', group: 'Rounds', label: 'Round length (seconds)', type: 'range', min: 30, max: 300, step: 10, def: 120 },
  { key: 'taggerTurns', group: 'Rounds', label: 'Tagger turns per player', type: 'range', min: 1, max: 3, step: 1, def: 1,
    hint: 'Total rounds = players × turns. The tagger switches every round.' },
  { key: 'headStart', group: 'Rounds', label: 'Runner head start (seconds)', type: 'range', min: 0, max: 10, step: 1, def: 3 },
  { key: 'mapSize', group: 'Rounds', label: 'Neighbourhood size', type: 'select', def: 'medium',
    options: [['tiny', 'Tiny (2–3 players)'], ['small', 'Small (cosy)'], ['medium', 'Medium'], ['large', 'Large (sprawling)']] },
  { key: 'maxPlayers', group: 'Rounds', label: 'Max players', type: 'range', min: 2, max: 12, step: 1, def: 8 },
  { key: 'allowLateJoin', group: 'Rounds', label: 'Allow joining mid-game', type: 'toggle', def: true },

  // --- Words ---
  // Categories have their own editor in the waiting room rather than a plain form row.
  { key: 'disabledCategories', group: 'Words', type: 'disabledCategories', def: [] },
  { key: 'customCategories', group: 'Words', type: 'customCategories', def: [] },
  { key: 'wordDensity', group: 'Words', label: 'Word density', type: 'select', def: 'normal',
    options: [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']] },
  { key: 'distractorPct', group: 'Words', label: 'Distractor words (%)', type: 'range', min: 10, max: 70, step: 5, def: 40 },
  { key: 'wordRespawn', group: 'Words', label: 'Word respawn delay (seconds)', type: 'range', min: 1, max: 20, step: 1, def: 5 },

  // --- Movement & tagging ---
  { key: 'taggerSpeed', group: 'Chase', label: 'Tagger speed bonus (%)', type: 'range', min: 0, max: 60, step: 5, def: 25 },
  { key: 'dashCooldown', group: 'Chase', label: 'Runner dash cooldown (seconds)', type: 'range', min: 2, max: 12, step: 0.5, def: 4 },
  { key: 'pounceCooldown', group: 'Chase', label: 'Tagger pounce cooldown (seconds)', type: 'range', min: 3, max: 20, step: 1, def: 7 },
  { key: 'houseHiding', group: 'Chase', label: 'Runners hidden inside houses', type: 'toggle', def: true },
  { key: 'hideLimit', group: 'Chase', label: 'Hiding time limit (seconds)', type: 'range', min: 0, max: 30, step: 1, def: 8, showIf: { houseHiding: true },
    hint: 'After this long indoors the tagger can see you again. It refills while you are outside. 0 = no limit.' },
  { key: 'pulseInterval', group: 'Chase', label: 'Reveal pulse every (seconds)', type: 'range', min: 5, max: 30, step: 1, def: 12 },
  { key: 'pulseDuration', group: 'Chase', label: 'Reveal arrows last (seconds)', type: 'range', min: 1, max: 6, step: 0.5, def: 3 },
  { key: 'tagImmunity', group: 'Chase', label: 'Immunity after respawn (seconds)', type: 'range', min: 1, max: 8, step: 0.5, def: 3 },

  // --- Power-ups ---
  { key: 'powerupAmount', group: 'Power-ups', label: 'Power-up amount', type: 'select', def: 'normal',
    options: [['off', 'None'], ['few', 'Few'], ['normal', 'Normal'], ['lots', 'Lots']] },
  { key: 'powerupSeconds', group: 'Power-ups', label: 'Speed / shield duration (seconds)', type: 'range', min: 3, max: 15, step: 1, def: 7 },
  { key: 'puSpeed', group: 'Power-ups', label: '⚡ Speed boost', type: 'toggle', def: true },
  { key: 'puShield', group: 'Power-ups', label: '🛡️ Shield', type: 'toggle', def: true },
  { key: 'puBlink', group: 'Power-ups', label: '✨ Teleport (blink)', type: 'toggle', def: true },

  { key: 'runnerBlink', group: 'Power-ups', label: 'Runner teleport distance', type: 'range', min: 4, max: 18, step: 1, def: 12, showIf: { puBlink: true } },
  { key: 'taggerBlink', group: 'Power-ups', label: 'Tagger teleport distance', type: 'range', min: 2, max: 18, step: 1, def: 6, showIf: { puBlink: true } },

  // --- Points ---
  { key: 'ptsCorrect', group: 'Points', label: 'Correct word (+)', type: 'range', min: 1, max: 50, step: 1, def: 10 },
  { key: 'ptsWrong', group: 'Points', label: 'Distractor word (−)', type: 'range', min: 0, max: 50, step: 1, def: 5 },
  { key: 'streakBonus', group: 'Points', label: 'Bonus for every 3 correct in a row (+)', type: 'range', min: 0, max: 30, step: 1, def: 5 },
  { key: 'taggerWordPct', group: 'Points', label: 'Tagger word points (% of normal)', type: 'range', min: 0, max: 100, step: 10, def: 50,
    hint: 'Below 100% rewards the tagger for chasing instead of collecting.' },
  { key: 'ptsTagged', group: 'Points', label: 'Getting tagged (−)', type: 'range', min: 0, max: 100, step: 5, def: 15 },
  { key: 'ptsTag', group: 'Points', label: 'Tagger catches a runner (+)', type: 'range', min: 0, max: 100, step: 5, def: 35 },
];

export const MAX_CUSTOM_CATEGORIES = 10;
export const MIN_CUSTOM_WORDS = 5;
const CUSTOM_NAME_MAX = 30;
const CUSTOM_WORDS_MAX = 2000;

const CATEGORY_KEYS = ['disabledCategories', 'customCategories'];

// Movement abilities differ by role; both sides use this so client and server always agree.
export function ability(settings, isTagger) {
  return isTagger
    ? { mult: PHYS.pounceMult, time: PHYS.pounceTime, cooldown: settings.pounceCooldown, blink: settings.taggerBlink, boost: PHYS.taggerSpeedMult }
    : { mult: PHYS.dashMult, time: PHYS.dashTime, cooldown: settings.dashCooldown, blink: settings.runnerBlink, boost: PHYS.speedMult };
}

// Everything except the host's categories, tuned for the number of players. The numbers come from
// bot matches played on the real game rules (npm run balance).
export function recommendedSettings(players = 4) {
  const s = defaultSettings();
  for (const k of CATEGORY_KEYS) delete s[k];
  delete s.maxPlayers;
  return Object.assign(s, tuning(players));
}
function tuning(n) {
  if (n <= 3) return { mapSize: 'tiny', roundSeconds: 90, taggerTurns: n === 2 ? 2 : 1, taggerSpeed: 20, ptsTag: n === 2 ? 25 : 30 };
  if (n <= 6) return { mapSize: 'small' };
  if (n <= 10) return { mapSize: 'medium' };
  return { mapSize: 'large' };
}

// Is this game already on the recommended settings for this many players?
export function isRecommended(settings, players) {
  return Object.entries(recommendedSettings(players)).every(([k, v]) => settings[k] === v);
}

export function defaultSettings() {
  const s = {};
  for (const f of SETTINGS_SCHEMA) s[f.key] = Array.isArray(f.def) ? [...f.def] : f.def;
  return s;
}

export function sanitizeSettings(input, categoryNames = [], base = defaultSettings()) {
  const out = { ...base };
  if (!input || typeof input !== 'object') return out;
  for (const f of SETTINGS_SCHEMA) {
    if (!(f.key in input)) continue;
    const v = input[f.key];
    switch (f.type) {
      case 'range': {
        const n = Number(v);
        if (Number.isFinite(n)) out[f.key] = Math.min(f.max, Math.max(f.min, Math.round(n / f.step) * f.step));
        break;
      }
      case 'toggle': out[f.key] = !!v; break;
      case 'select': if (f.options.some((o) => o[0] === v)) out[f.key] = v; break;
      case 'disabledCategories':
        if (Array.isArray(v)) out[f.key] = categoryNames.filter((n) => v.includes(n));
        break;
      case 'customCategories':
        if (Array.isArray(v)) out[f.key] = v.slice(0, MAX_CUSTOM_CATEGORIES).filter((c) => c && typeof c === 'object').map(cleanCategory);
        break;
    }
  }
  return out;
}

function cleanCategory(c) {
  const text = (t, max) => (typeof t === 'string' ? t.slice(0, max) : '');
  return {
    name: text(c.name, CUSTOM_NAME_MAX).replace(/[<>\u0000-\u001f]/g, ''),
    words: text(c.words, CUSTOM_WORDS_MAX),
    decoys: text(c.decoys, CUSTOM_WORDS_MAX),
    on: c.on !== false,
  };
}

// What stops the host from starting with these categories? Returns a message, or null when all is well.
export function categoryProblem(settings, categoryNames) {
  const custom = settings.customCategories.filter((c) => c.on);
  for (const c of custom) {
    const n = parseCustomWords(c.words).length;
    const name = c.name.trim();
    if (!name) return 'One of your custom categories needs a name.';
    if (n < MIN_CUSTOM_WORDS) return `“${name}” needs at least ${MIN_CUSTOM_WORDS} words (it has ${n}).`;
  }
  if (!custom.length && settings.disabledCategories.length >= categoryNames.length) return 'Switch on at least one category.';
  return null;
}

export function parseCustomWords(text) {
  if (typeof text !== 'string') return [];
  const seen = new Set();
  const words = [];
  for (const raw of text.split(/[\n,;]+/)) {
    const w = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!w) continue;
    const k = w.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    words.push(w);
    if (words.length >= 100) break;
  }
  return words;
}

export const AVATARS = ['bear', 'bunny', 'cat', 'pup', 'chick'];
export const COLORS = ['#ff6b6b', '#ff9f43', '#feca57', '#1dd1a1', '#48dbfb', '#54a0ff', '#5f27cd', '#ff9ff3', '#c8d6e5', '#8d6e63', '#10ac84', '#222f3e'];

// Movement / gameplay constants shared by client + server
export const PHYS = {
  baseSpeed: 7.2,      // runner speed (units / second)
  dashMult: 2.4,       // dash speed multiplier
  dashTime: 0.38,      // dash duration (seconds)
  pounceMult: 1.9,     // the tagger's shorter, weaker burst (on top of the tagger speed bonus)
  pounceTime: 0.3,
  speedMult: 1.45,     // speed power-up multiplier for runners
  taggerSpeedMult: 1.2, // ...and for the tagger, who is already faster
  tagPause: 1,         // seconds after a tag before the tagger can tag again
  maxBlink: 2,         // max stored blink charges
  tagRadius: 1.45,
  pickRadius: 1.45,
  powerRadius: 1.6,
};
