// Word Chase - the host's category panel: switch built-in categories on/off and write up to ten more
import { MAX_CUSTOM_CATEGORIES, MIN_CUSTOM_WORDS, parseCustomWords, categoryProblem } from '/shared/settings.js';
import { $, esc } from './ui.js';

const STORE = 'wc-custom-categories';

// Custom categories are remembered on this device so a teacher only types them once
export function savedCategories() {
  try { const v = JSON.parse(localStorage.getItem(STORE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

export class CategoryPanel {
  constructor(builtIn, onChange) {
    this.builtIn = builtIn;
    this.onChange = onChange;
    this.disabled = new Set();
    this.custom = [];
    this.readonly = true;
    this.open = -1; // which custom category is being edited
    this.key = '';
    $('#catAll').onclick = () => { this.disabled.clear(); this.changed(true); };
    $('#catNone').onclick = () => { this.disabled = new Set(this.builtIn.map((c) => c.name)); this.changed(true); };
    $('#catAdd').onclick = () => {
      if (this.custom.length >= MAX_CUSTOM_CATEGORIES) return;
      this.custom.push({ name: '', words: '', decoys: '', on: true });
      this.open = this.custom.length - 1;
      this.changed(true);
      $('#catCustom .cc-name')?.focus();
    };
  }

  // Take values from the server. The host's own screen is the source of truth while they edit,
  // so their typing is never overwritten by an echo of an older version.
  load(settings, readonly, gameId) {
    const key = `${gameId}:${readonly}`;
    if (!readonly && key === this.key) return;
    this.key = key;
    this.readonly = readonly;
    this.disabled = new Set(settings.disabledCategories);
    this.custom = settings.customCategories.map((c) => ({ ...c }));
    if (readonly) this.open = -1;
    this.render();
  }

  value() { return { disabledCategories: [...this.disabled], customCategories: this.custom.map((c) => ({ ...c })) }; }

  changed(rerender) {
    if (rerender) this.render(); else this.summary();
    try { localStorage.setItem(STORE, JSON.stringify(this.custom)); } catch { /* ignore */ }
    this.onChange();
  }

  summary() {
    const on = this.builtIn.length - this.disabled.size + this.custom.filter((c) => c.on).length;
    const problem = categoryProblem(this.value(), this.builtIn.map((c) => c.name));
    $('#catCount').textContent = `${on} switched on`;
    $('#catProblem').textContent = problem || '';
    $('#catAdd').disabled = this.custom.length >= MAX_CUSTOM_CATEGORIES;
    $('#catAdd').textContent = this.custom.length >= MAX_CUSTOM_CATEGORIES ? `All ${MAX_CUSTOM_CATEGORIES} custom categories used` : `＋ Add your own category (${this.custom.length}/${MAX_CUSTOM_CATEGORIES})`;
  }

  render() {
    $('#catPanel').classList.toggle('readonly', this.readonly);
    const chips = $('#catBuiltIn');
    chips.innerHTML = '';
    for (const c of this.builtIn) {
      const b = document.createElement('button');
      const on = !this.disabled.has(c.name);
      b.type = 'button';
      b.className = `cat-chip${on ? ' on' : ''}`;
      b.setAttribute('aria-pressed', on);
      b.title = c.hint;
      b.disabled = this.readonly;
      b.innerHTML = `${esc(c.emoji)} ${esc(c.name)}`;
      b.onclick = () => {
        const now = this.disabled.has(c.name);
        if (now) this.disabled.delete(c.name); else this.disabled.add(c.name);
        b.classList.toggle('on', now);
        b.setAttribute('aria-pressed', now);
        this.changed(false);
      };
      chips.appendChild(b);
    }
    const list = $('#catCustom');
    list.innerHTML = '';
    this.custom.forEach((c, i) => list.appendChild(this.customRow(c, i)));
    this.summary();
  }

  customRow(c, i) {
    const li = document.createElement('li');
    const editing = this.open === i && !this.readonly;
    const count = () => parseCustomWords(c.words).length;
    const countText = () => { const n = count(); return `${n} word${n === 1 ? '' : 's'}${n < MIN_CUSTOM_WORDS ? ` – needs ${MIN_CUSTOM_WORDS}` : ''}`; };
    li.className = 'cc';
    li.innerHTML = `
      <div class="cc-head">
        <label class="toggle" title="Use this category"><input type="checkbox" aria-label="Use this category" ${c.on ? 'checked' : ''} ${this.readonly ? 'disabled' : ''}><span></span></label>
        <b class="cc-title">📝 ${esc(c.name.trim() || 'New category')}</b>
        <span class="cc-count${count() < MIN_CUSTOM_WORDS ? ' bad' : ''}">${countText()}</span>
        ${this.readonly ? '' : `<button type="button" class="btn small cc-edit">${editing ? 'Done' : 'Edit'}</button><button type="button" class="btn small ghost cc-del" title="Delete this category" aria-label="Delete this category">🗑️</button>`}
      </div>
      ${editing ? `<div class="cc-body">
        <label>Category name<input type="text" class="cc-name" maxlength="30" placeholder="e.g. Ocean animals" value="${esc(c.name)}"></label>
        <label>Words that fit <small>separate with commas or new lines, at least ${MIN_CUSTOM_WORDS}</small><textarea class="cc-words" maxlength="2000" placeholder="e.g. dolphin, octopus, seahorse, lobster, stingray">${esc(c.words)}</textarea></label>
        <label>Decoy words that don't fit <small>optional – with 5 or more, only these are used as decoys; otherwise they come from other categories</small><textarea class="cc-decoys" maxlength="2000" placeholder="e.g. giraffe, eagle, camel, hamster, spider">${esc(c.decoys)}</textarea></label>
      </div>` : ''}`;
    if (this.readonly) return li;
    li.querySelector('.toggle input').onchange = (e) => { c.on = e.target.checked; this.changed(false); };
    li.querySelector('.cc-edit').onclick = () => { this.open = editing ? -1 : i; this.render(); };
    li.querySelector('.cc-del').onclick = () => {
      if (count() && !confirm(`Delete “${c.name.trim() || 'this category'}” and its words?`)) return;
      this.custom.splice(i, 1);
      this.open = -1;
      this.changed(true);
    };
    if (editing) {
      li.querySelector('.cc-name').oninput = (e) => { c.name = e.target.value; li.querySelector('.cc-title').textContent = `📝 ${c.name.trim() || 'New category'}`; this.changed(false); };
      li.querySelector('.cc-decoys').oninput = (e) => { c.decoys = e.target.value; this.changed(false); };
      li.querySelector('.cc-words').oninput = (e) => {
        c.words = e.target.value;
        const el = li.querySelector('.cc-count');
        el.textContent = countText();
        el.classList.toggle('bad', count() < MIN_CUSTOM_WORDS);
        this.changed(false);
      };
    }
    return li;
  }
}
