// Word Chase - DOM user interface helpers (menus, waiting room, results)
import { SETTINGS_SCHEMA } from '/shared/settings.js';

export const $ = (sel) => document.querySelector(sel);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const AVATAR_EMOJI = { bear: '🐻', bunny: '🐰', cat: '🐱', pup: '🐶', chick: '🐥' };

export function show(id, on = true) { document.getElementById(id).classList.toggle('hidden', !on); }

export function toast(text, err = false) {
  const el = document.createElement('div');
  el.className = `toast${err ? ' err' : ''}`;
  el.textContent = text;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

export function feed(html) {
  const el = document.createElement('div');
  el.innerHTML = html;
  const f = $('#feed');
  f.prepend(el);
  while (f.children.length > 5) f.lastChild.remove();
  setTimeout(() => el.remove(), 6000);
}

export function popup(text, x, y, good) {
  const el = document.createElement('div');
  el.className = `popup ${good ? 'good' : 'bad'}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

let bannerTimer = null;
export function banner(html, cls = '', ms = 2500) {
  const b = $('#banner');
  b.className = `banner ${cls}`;
  b.innerHTML = html;
  clearTimeout(bannerTimer);
  if (ms > 0) bannerTimer = setTimeout(() => b.classList.add('hidden'), ms);
}
export function hideBanner() { $('#banner').classList.add('hidden'); }

// ---------------------------------------------------------------- game list
export function renderGameList(games, onJoin) {
  const ul = $('#gameList');
  ul.innerHTML = '';
  if (!games.length) {
    ul.innerHTML = '<li class="empty">No games yet – host one below! 🏡</li>';
    return;
  }
  for (const g of games) {
    const li = document.createElement('li');
    li.className = 'game-item';
    const playing = g.phase !== 'lobby';
    const status = playing ? `<span class="status playing">Round ${g.round}/${g.totalRounds || '?'}</span>` : '<span class="status lobby">Waiting</span>';
    li.innerHTML = `
      <div class="gi-main">
        <div class="gi-name">${esc(g.name)} ${status}</div>
        <div class="gi-meta">Host: ${esc(g.host)} · ${g.players}/${g.maxPlayers} players
          <span class="dots">${g.colors.map((c) => `<i style="background:${esc(c)}"></i>`).join('')}</span>
          · code <b>${esc(g.id)}</b></div>
      </div>`;
    const btn = document.createElement('button');
    btn.className = 'btn primary';
    btn.textContent = g.joinable ? (playing ? 'Join in' : 'Join') : (g.players >= g.maxPlayers ? 'Full' : 'Locked');
    btn.disabled = !g.joinable;
    btn.onclick = () => onJoin(g.id);
    li.appendChild(btn);
    ul.appendChild(li);
  }
}

// ---------------------------------------------------------------- settings form
export function buildSettingsForm(form, categories, onChange) {
  form.innerHTML = '';
  const groups = new Map();
  for (const f of SETTINGS_SCHEMA) {
    if (!groups.has(f.group)) {
      const fs = document.createElement('fieldset');
      fs.innerHTML = `<legend>${esc(f.group)}</legend>`;
      form.appendChild(fs);
      groups.set(f.group, fs);
    }
    const row = document.createElement('div');
    row.className = `set-row${f.type === 'textarea' ? ' wide' : ''}`;
    row.dataset.key = f.key;
    const id = `set-${f.key}`;
    let control = '';
    switch (f.type) {
      case 'range':
        control = `<div class="range-wrap"><input type="range" id="${id}" name="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}"><output></output></div>`;
        break;
      case 'toggle':
        control = `<label class="toggle"><input type="checkbox" id="${id}" name="${f.key}"><span></span></label>`;
        break;
      case 'select':
        control = `<select id="${id}" name="${f.key}">${f.options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`;
        break;
      case 'category':
        control = `<select id="${id}" name="${f.key}">${categories.map((c) => `<option value="${esc(c.name)}">${esc(c.emoji)} ${esc(c.name)}</option>`).join('')}</select>`;
        break;
      case 'text':
        control = `<input type="text" id="${id}" name="${f.key}" maxlength="${f.maxLength}">`;
        break;
      case 'textarea':
        control = `<textarea id="${id}" name="${f.key}" maxlength="${f.maxLength}" placeholder="e.g. because, necessary, separate, believe, ..."></textarea>`;
        break;
    }
    row.innerHTML = `<label for="${id}">${esc(f.label)}</label>${control}${f.hint ? `<div class="hint">${esc(f.hint)}</div>` : ''}`;
    groups.get(f.group).appendChild(row);
  }
  form.addEventListener('input', (e) => {
    const out = e.target.parentElement.querySelector('output');
    if (out) out.textContent = e.target.value;
    applyShowIf(form, readSettingsForm(form));
    onChange(readSettingsForm(form));
  });
}

export function readSettingsForm(form) {
  const s = {};
  for (const f of SETTINGS_SCHEMA) {
    const el = form.elements[f.key];
    if (!el) continue;
    if (f.type === 'toggle') s[f.key] = el.checked;
    else if (f.type === 'range') s[f.key] = Number(el.value);
    else s[f.key] = el.value;
  }
  return s;
}

export function fillSettingsForm(form, settings, readonly) {
  form.classList.toggle('readonly', readonly);
  const active = document.activeElement;
  for (const f of SETTINGS_SCHEMA) {
    const el = form.elements[f.key];
    if (!el || (!readonly && el === active)) continue;
    const v = settings[f.key];
    if (f.type === 'toggle') el.checked = !!v;
    else el.value = v;
    el.disabled = readonly;
    const out = el.parentElement.querySelector('output');
    if (out) out.textContent = v;
  }
  applyShowIf(form, settings);
}

function applyShowIf(form, settings) {
  for (const f of SETTINGS_SCHEMA) {
    if (!f.showIf) continue;
    const row = form.querySelector(`[data-key="${f.key}"]`);
    const ok = Object.entries(f.showIf).every(([k, v]) => settings[k] === v);
    row.classList.toggle('hidden', !ok);
  }
}

// ---------------------------------------------------------------- waiting room
export function renderWaiting(game, myId) {
  $('#roomName').textContent = game.name;
  $('#roomCode').textContent = game.id;
  $('#playerCount').textContent = `(${game.players.length}/${game.settings.maxPlayers})`;
  const ul = $('#playerList');
  ul.innerHTML = '';
  for (const p of game.players) {
    const li = document.createElement('li');
    if (p.id === myId) li.className = 'you';
    li.innerHTML = `<span class="chip" style="background:${esc(p.color)}">${AVATAR_EMOJI[p.avatar] || ''}</span>
      <span>${esc(p.name)}${p.id === myId ? ' (you)' : ''}</span>
      ${p.isHost ? '<span class="tag">👑 host</span>' : ''}`;
    ul.appendChild(li);
  }
  const isHost = game.hostId === myId;
  const start = $('#startBtn');
  start.classList.toggle('hidden', !isHost);
  start.disabled = game.players.length < 2;
  const msg = $('#waitMsg');
  if (game.players.length < 2) msg.textContent = 'Waiting for at least one more player to join…';
  else if (isHost) msg.textContent = `Ready! ${game.players.length * game.settings.taggerTurns} rounds – everyone gets a turn as the tagger.`;
  else msg.textContent = 'Waiting for the host to start the game…';
  $('#settingsWho').textContent = isHost ? 'you are the host – tweak away!' : 'only the host can change these';
}

// ---------------------------------------------------------------- results
export function renderRoundEnd(data, myId) {
  const reason = data.reason === 'taggerLeft' ? 'The tagger left the game.' : '';
  $('#reTitle').textContent = `Round ${data.round} of ${data.totalRounds} complete!`;
  $('#reSub').innerHTML = `${esc(data.category.emoji)} <b>${esc(data.category.name)}</b> ${reason ? `· ${esc(reason)}` : ''}`;
  const rows = data.results.map((r, i) => `
    <tr${r.id === myId ? ' style="background:#eef1ff"' : ''}>
      <td>${i + 1}</td>
      <td><span class="chip" style="background:${esc(r.color)}"></span>${esc(r.name)}${r.wasTagger ? ' 🎯' : ''}</td>
      <td><div class="wchips">${r.words.map((w) => `<span class="wchip ${w.c ? 'ok' : 'no'}">${esc(w.t)}</span>`).join('') || '<span class="muted">no words</span>'}</div></td>
      <td class="num">${r.wasTagger ? `🏷️ ${r.stats.tags}` : `💥 ${r.stats.tagged}`}</td>
      <td class="num">${r.roundScore >= 0 ? '+' : ''}${r.roundScore}</td>
      <td class="num">${r.score}</td>
    </tr>`).join('');
  const examples = data.sampleWords && data.sampleWords.length
    ? `<p class="muted" style="margin-top:10px;text-align:left"><b>Words that fit “${esc(data.category.name)}”:</b> ${data.sampleWords.map(esc).join(', ')}</p>` : '';
  $('#reTable').innerHTML = `<table class="res-table"><thead><tr><th>#</th><th>Player</th><th>Words collected</th><th>Tags</th><th>Round</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>${examples}`;
}

export function renderGameOver(data, myId, isHost) {
  const top = data.standings.slice(0, 3);
  const order = [1, 0, 2].filter((i) => top[i]);
  const heights = [120, 90, 70];
  const medals = ['🥇', '🥈', '🥉'];
  $('#podium').innerHTML = order.map((i) => `
    <div class="pd">
      <div class="nm">${AVATAR_EMOJI[top[i].avatar] || ''} ${esc(top[i].name)}</div>
      <div class="bar" style="height:${heights[i]}px;background:${esc(top[i].color)}">${medals[i]}</div>
      <div><b>${top[i].score}</b> pts</div>
    </div>`).join('');
  $('#goTable').innerHTML = `<table class="res-table"><thead><tr><th>#</th><th>Player</th><th>✅ Correct</th><th>❌ Wrong</th><th>🏷️ Tags</th><th>💥 Tagged</th><th>Score</th></tr></thead><tbody>${
    data.standings.map((r, i) => `<tr${r.id === myId ? ' style="background:#eef1ff"' : ''}>
      <td>${i + 1}</td><td><span class="chip" style="background:${esc(r.color)}"></span>${esc(r.name)}</td>
      <td class="num">${r.stats.correct}</td><td class="num">${r.stats.wrong}</td><td class="num">${r.stats.tags}</td><td class="num">${r.stats.tagged}</td>
      <td class="num">${r.score}</td></tr>`).join('')}</tbody></table>`;
  $('#goLobbyBtn').classList.toggle('hidden', !isHost);
  $('#goNote').textContent = isHost ? '' : 'Waiting for the host to head back to the waiting room…';
}

export function renderScoreboard(players, myId, taggerId) {
  const list = [...players].sort((a, b) => b.score - a.score);
  $('#scoreboard').innerHTML = list.map((p) => `
    <li class="${p.id === myId ? 'me' : ''}">
      <span class="chip" style="background:${esc(p.color)}"></span>
      <span class="nm">${esc(p.name)}</span>
      ${p.id === taggerId ? '<span class="it">IT</span>' : ''}
      <span class="sc">${p.score}</span>
    </li>`).join('');
}
