// Phone view (≤ 600px): presets, volume, assistant. It drives the editor's existing controls (#prev, #vol, #list, ...)
// and mirrors their state, so app.js needs no changes. The tab bar switches body class phone-presets/-chat/-edit
// (CSS in index.html). Spec: docs/superpowers/specs/2026-12-07-iphone-ui-design.md
import { loadFavs, saveFavs, toggleFav, MAX_FAVS } from './presetfavs.js';

const USER_FIRST = 151;

// Split the preset list into own presets and factory presets, filtered by number or name.
export function groupPresets(items, query) {
  const q = query.trim().toLowerCase();
  const hit = (i) => !q || String(i.n).padStart(3, '0').includes(q) || i.name.toLowerCase().includes(q);
  const shown = items.filter(hit);
  return { user: shown.filter((i) => i.n >= USER_FIRST), factory: shown.filter((i) => i.n < USER_FIRST) };
}

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const watch = (node, fn, opts = { childList: true, characterData: true, subtree: true, attributes: true }) => {
  new MutationObserver(fn).observe(node, opts);
  fn();
};

export async function initPhone() {
  const status = el('span', { className: 'status' });
  const connect = el('button', { textContent: 'Connect', onclick: () => $('connect').click() });
  const nr = el('b', { className: 'pNr' });
  const name = el('span');
  const star = el('button', { className: 'pStar', ariaLabel: 'Favourite' });
  const prev = el('button', { textContent: '‹ Previous', onclick: () => $('prev').click() });
  const next = el('button', { textContent: 'Next ›', onclick: () => $('next').click() });
  const vol = el('input', { type: 'range', min: 0, max: 100, ariaLabel: 'Preset volume' });
  const volOut = el('output');
  vol.oninput = () => { $('vol').value = vol.value; $('vol').dispatchEvent(new Event('input')); };
  const save = el('button', { onclick: () => $('quickSave').click() });
  const unsaved = el('div', { className: 'pUnsaved' }, el('span', { textContent: 'Unsaved changes' }), save);
  const search = el('input', { type: 'search', placeholder: 'Search presets', ariaLabel: 'Search presets' });
  const favRow = el('div', { className: 'pFavs' });
  const msg = el('div', { className: 'hint' });
  const user = el('div', { className: 'pList' });
  const factory = el('div', { className: 'pList' });
  const factoryBox = el('details', {}, el('summary', { textContent: 'Factory presets' }), factory);
  const allBox = el('details', { className: 'pAll' }, el('summary', { textContent: 'All presets' }),
    search, el('h3', { textContent: 'My presets' }), user, factoryBox);

  const phone = el('div', { id: 'phone' },
    el('div', { className: 'pTop' }, status, connect, nr), el('div', { className: 'pName' }, name, star),
    el('div', { className: 'pNav' }, prev, next),
    el('label', { className: 'pVol' }, 'Volume', vol, volOut), unsaved,
    favRow, msg, allBox);

  // Preset list: read from #list ("005 Name" buttons, .cur = current); a tap clicks the original button.
  const item = (i) => el('button', {
    className: i.cur ? 'cur' : '', textContent: `${String(i.n).padStart(3, '0')} ${i.name}`,
    onclick: () => { select(i.n); allBox.open = false; },
  });
  const { host } = await import('./bridge.js');   // not at the top: the node tests import this file
  let favs = await loadFavs(host);
  let items = [];
  const select = (n) => $('list').children[n - 1]?.click();
  function drawFavs() {
    const cur = items.find((i) => i.cur);
    star.textContent = cur && favs.includes(cur.n) ? '★' : '☆';
    star.hidden = !cur;
    favRow.replaceChildren(...favs.map((n) => el('button', {
      className: cur?.n === n ? 'cur' : '', onclick: () => select(n),
      textContent: `${String(n).padStart(3, '0')} ${items[n - 1]?.name ?? ''}`,
    })));
    if (!favs.length) favRow.append(el('span', { className: 'hint', textContent: `Tap ☆ to make the current preset a favourite (up to ${MAX_FAVS}).` }));
  }
  star.onclick = () => {
    const cur = items.find((i) => i.cur);
    if (!cur) return;
    const r = toggleFav(favs, cur.n);
    msg.textContent = r.full ? `Up to ${MAX_FAVS} favourites: remove one first (tap it, then ★).` : '';
    if (r.full) return;
    favs = r.list;
    drawFavs();
    saveFavs(host, favs).catch(() => { msg.textContent = 'Could not save the favourites on the board.'; });
  };
  function drawList() {
    items = [...$('list').children].map((b) => ({ n: +b.textContent.slice(0, 3), name: b.textContent.slice(4), cur: b.classList.contains('cur') }));
    const g = groupPresets(items, search.value);
    user.replaceChildren(...g.user.map(item));
    factory.replaceChildren(...g.factory.map(item));
    if (search.value.trim()) factoryBox.open = true;
    const cur = items.find((i) => i.cur);
    nr.textContent = cur ? `P${String(cur.n).padStart(3, '0')}` : '';
    name.textContent = cur?.name ?? '';
    drawFavs();
  }
  search.oninput = drawList;
  watch($('list'), drawList, { childList: true });
  watch($('status'), () => { status.textContent = $('status').textContent; status.className = $('status').className; });
  watch($('connect'), () => { connect.hidden = $('connect').classList.contains('connected'); }, { attributes: true });
  watch($('volOut'), () => { vol.value = volOut.textContent = $('volOut').textContent; });
  watch($('unsaved'), () => {
    unsaved.hidden = $('unsaved').hidden;
    save.textContent = $('quickSave').textContent || 'Save';
    save.disabled = $('quickSave').disabled;
  });

  const tabs = el('nav', { id: 'tabs' });
  const show = (tab) => {
    document.body.classList.remove('phone-presets', 'phone-chat', 'phone-edit');
    document.body.classList.add(`phone-${tab}`);
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.tab === tab);
    if (tab === 'presets') phone.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  };
  tabs.append(...[['presets', 'Presets'], ['chat', 'Assistant'], ['edit', 'Edit']]
    .map(([tab, label]) => { const b = el('button', { textContent: label, onclick: () => show(tab) }); b.dataset.tab = tab; return b; }));
  document.querySelector('.layout').before(phone);
  document.body.append(tabs);
  show('presets');
}
