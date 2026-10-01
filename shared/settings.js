// Word Chase - host-customisable game settings (shared by server + client)

export const SETTINGS_SCHEMA = [
  // --- Rounds ---
  { key: 'roundSeconds', group: 'Rounds', label: 'Round length (seconds)', type: 'range', min: 30, max: 300, step: 10, def: 120 },
  { key: 'taggerTurns', group: 'Rounds', label: 'Tagger turns per player', type: 'range', min: 1, max: 3, step: 1, def: 1,
    hint: 'Total rounds = players × turns. The tagger switches every round.' },
  { key: 'headStart', group: 'Rounds', label: 'Runner head start (seconds)', type: 'range', min: 0, max: 10, step: 1, def: 3 },
  { key: 'mapSize', group: 'Rounds', label: 'Neighbourhood size', type: 'select', def: 'medium',
    options: [['small', 'Small (cosy)'], ['medium', 'Medium'], ['large', 'Large (sprawling)']] },
  { key: 'maxPlayers', group: 'Rounds', label: 'Max players', type: 'range', min: 2, max: 12, step: 1, def: 8 },
  { key: 'allowLateJoin', group: 'Rounds', label: 'Allow joining mid-game', type: 'toggle', def: true },

  // --- Words ---
  { key: 'categoryMode', group: 'Words', label: 'Category', type: 'select', def: 'rotate',
    options: [['rotate', 'New random category each round'], ['fixed', 'Same category every round'], ['custom', 'My own custom word list']] },
  { key: 'category', group: 'Words', label: 'Fixed category', type: 'category', def: 'Action Verbs', showIf: { categoryMode: 'fixed' } },
  { key: 'customName', group: 'Words', label: 'Custom category name', type: 'text', maxLength: 30, def: 'Spelling Words', showIf: { categoryMode: 'custom' } },
  { key: 'customWords', group: 'Words', label: 'Custom words (comma or new-line separated)', type: 'textarea', maxLength: 2000, def: '', showIf: { categoryMode: 'custom' },
    hint: 'At least 5 words. Distractors are drawn from the built-in categories.' },
  { key: 'wordDensity', group: 'Words', label: 'Word density', type: 'select', def: 'normal',
    options: [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']] },
  { key: 'distractorPct', group: 'Words', label: 'Distractor words (%)', type: 'range', min: 10, max: 70, step: 5, def: 40 },
  { key: 'wordRespawn', group: 'Words', label: 'Word respawn delay (seconds)', type: 'range', min: 1, max: 20, step: 1, def: 5 },

  // --- Movement & tagging ---
  { key: 'taggerSpeed', group: 'Chase', label: 'Tagger speed bonus (%)', type: 'range', min: 0, max: 60, step: 5, def: 20 },
  { key: 'dashCooldown', group: 'Chase', label: 'Runner dash cooldown (seconds)', type: 'range', min: 2, max: 12, step: 0.5, def: 4 },
  { key: 'houseHiding', group: 'Chase', label: 'Runners hidden inside houses', type: 'toggle', def: true },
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

  // --- Points ---
  { key: 'ptsCorrect', group: 'Points', label: 'Correct word (+)', type: 'range', min: 1, max: 50, step: 1, def: 10 },
  { key: 'ptsWrong', group: 'Points', label: 'Distractor word (−)', type: 'range', min: 0, max: 50, step: 1, def: 5 },
  { key: 'ptsTagged', group: 'Points', label: 'Getting tagged (−)', type: 'range', min: 0, max: 100, step: 5, def: 15 },
  { key: 'ptsTag', group: 'Points', label: 'Tagger catches a runner (+)', type: 'range', min: 0, max: 100, step: 5, def: 20 },
];

export function defaultSettings() {
  const s = {};
  for (const f of SETTINGS_SCHEMA) s[f.key] = f.def;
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
      case 'category': if (categoryNames.includes(v)) out[f.key] = v; break;
      case 'text': case 'textarea':
        if (typeof v === 'string') out[f.key] = v.slice(0, f.maxLength);
        break;
    }
  }
  return out;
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
  speedMult: 1.45,     // speed power-up multiplier
  blinkDist: 9,        // teleport distance
  maxBlink: 2,         // max stored blink charges
  tagRadius: 1.45,
  pickRadius: 1.45,
  powerRadius: 1.6,
};
