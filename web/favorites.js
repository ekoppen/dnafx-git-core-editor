// Favourite sounds, kept in this browser (localStorage). Loading one sends it to the pedal.
import { MODULE_WORDS } from './protocol.js';

const KEY = 'dnafx-favorites';
const FORMAT = 'dnafx-favorites';
const valid = (f) => typeof f?.name === 'string' && f.name.trim() && f.exp && typeof f.exp === 'object'
  && Array.isArray(f.modules) && f.modules.length === MODULE_WORDS.length
  && f.modules.every((w, i) => Array.isArray(w) && w.length === MODULE_WORDS[i] && w.every((v) => Number.isInteger(v) && v >= 0 && v <= 0xffff));
// Static icons (no user data), same stroke style as the header.
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON_ADD = icon('<path d="M12 3l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.5l-5.3 2.8 1.1-5.9L3.4 9.3l6-.8z"/><path d="M19 2v4M17 4h4"/>');
const ICON_SAVE = icon('<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>');
const ICON_OPEN = icon('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v1"/><path d="M3 7v11a1 1 0 0 0 1 1h13.5a1 1 0 0 0 1-.8L21 11H7.5a1 1 0 0 0-1 .8L4 19"/>');
const iconButton = (svg, label, cls) => { const b = el('button', { className: `icon ${cls}`, title: label, ariaLabel: label }); b.innerHTML = svg; return b; };
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(valid) : [];
  } catch { return []; }
}
const write = (list) => localStorage.setItem(KEY, JSON.stringify(list));

// Merge favourites from a file; same name = replaced by the file's version.
async function importFile(file) {
  const data = JSON.parse(await file.text());
  if (data?.format !== FORMAT || !Array.isArray(data.favorites)) throw new Error('this is not a favorites file from this app');
  const incoming = data.favorites.filter(valid);
  if (!incoming.length) throw new Error('no valid favorites in this file');
  const names = new Set(incoming.map((f) => f.name));
  write([...read().filter((f) => !names.has(f.name)), ...incoming]);
  return { added: incoming.length, skipped: data.favorites.length - incoming.length };
}

// getSound(): current {name, modules, exp}; load(sound): put it in the editor and on the pedal;
// download(obj, filename) and status(text, cls) come from the app.
export function initFavorites(root, { getSound, load, download, status }) {
  const file = el('input', { type: 'file', accept: '.json', hidden: true });
  file.onchange = async () => {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    try {
      const { added, skipped } = await importFile(f);
      status(`${added} favorites loaded${skipped ? `, ${skipped} invalid skipped` : ''}`, 'ok');
      draw();
    } catch (e) { status(`loading favorites failed: ${e.message}`, 'err'); }
  };
  const draw = () => {
    const list = read();
    const add = iconButton(ICON_ADD, 'Save current sound as a favorite', 'add');
    add.onclick = () => {
      const s = getSound();
      const name = prompt('Name of this favorite:', s.name)?.trim();
      if (!name) return;
      write([...read().filter((f) => f.name !== name), { name, modules: structuredClone(s.modules), exp: { ...s.exp }, saved: new Date().toISOString() }]);
      draw();
    };
    const chips = list.map((f) => {
      const b = el('button', { className: 'fav', textContent: f.name, title: `Load and send to the pedal (saved ${f.saved?.slice(0, 10) ?? ''})` });
      b.onclick = () => load({ name: f.name.slice(0, 14), modules: structuredClone(f.modules), exp: { ...f.exp } });
      const x = el('button', { className: 'del', textContent: '✕', ariaLabel: `Remove ${f.name}` });
      x.onclick = () => { if (confirm(`Remove favorite "${f.name}"?`)) { write(read().filter((g) => g.name !== f.name)); draw(); } };
      return el('span', { className: 'chipwrap' }, b, x);
    });
    const save = iconButton(ICON_SAVE, 'Save all favorites to one file', 'io');
    save.disabled = !list.length;
    save.onclick = () => download({ format: FORMAT, version: 1, created: new Date().toISOString(), favorites: read() },
      `dnafx-favorites-${new Date().toISOString().slice(0, 10)}.json`);
    const open = iconButton(ICON_OPEN, 'Add favorites from a file', 'io');
    open.onclick = () => file.click();
    root.replaceChildren(el('span', { className: 'ttl', textContent: 'Favorites' }), add, save, open, file,
      ...(chips.length ? chips : [el('span', { className: 'empty', textContent: 'No favorites yet' })]));
  };
  draw();
}
