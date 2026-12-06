import { VID, PID, CMD, REPLY, MODULES, MODULE_WORDS, frame, words, readWords, toReports, Parser,
  parsePresetDump, parsePresetRecord, buildPresetRecord } from './protocol.js';
import { renderBoard, renderPedal, basedOn } from './board.js';
import { initAssistant, library } from './ai.js';
import { initFavorites } from './favorites.js';
import { initListen, openListen } from './listen.js';
import { buildDefs, rawRange, display, emptyState, phbToState, stateToPhb } from './model.js';

const $ = (id) => document.getElementById(id);
const defs = buildDefs(await (await fetch('types.json')).json());
let state = emptyState();
let device = null;
let page = null;              // module page the pedal currently shows
const parser = new Parser();

// ---------- logging ----------
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');
function log(dir, bytes, note = '') {
  const el = $('log');
  el.textContent += `${new Date().toLocaleTimeString()} ${dir} ${note}${hex(bytes)}\n`;
  if (el.textContent.length > 200_000) el.textContent = el.textContent.slice(-100_000);
  el.scrollTop = el.scrollHeight;
}
function status(text, cls = '') { $('status').textContent = $('status').title = text; $('status').className = `status ${cls}`; }

// ---------- USB ----------
let queue = Promise.resolve();
function send(cmd, data = []) {
  if (!device) return;
  const f = frame(cmd, data);
  queue = queue.then(async () => {
    log('→', f);
    for (const r of toReports(f)) await device.sendReport(0, r);
  }).catch((e) => { status(`send failed: ${e.message}`, 'err'); console.error(e); });
}

function onReport(e) {
  const b = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength);
  // Reports carry [length, payload...]; fall back to the whole report if that doesn't fit.
  const payload = b[0] > 0 && b[0] < b.length ? b.subarray(1, 1 + b[0]) : b;
  for (const f of parser.push(payload)) {
    log('←', [f.cmd, ...f.data], `cmd ${f.cmd.toString(16)}: `);
    handle(f);
  }
}

function handle({ cmd, data }) {
  for (const w of waiters.filter((w) => w.cmd === cmd)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(data); }
  const mod = cmd - REPLY.MODULE_FIRST;
  if (cmd === REPLY.INFO) {
    const name = new TextDecoder().decode(Uint8Array.from(data.slice(0, 32))).replace(/\0.*$/s, '');
    status(`connected: ${name}`, 'ok');
    showConnected(name);
    readCurrent();
    readAllPresets();
  } else if (cmd === REPLY.IR_NAMES) {
    send(CMD.READ_ALL, [0]);
  } else if (cmd === REPLY.PRESET_DATA || cmd === REPLY.PRESET_DATA_ONE) {
    const rec = parsePresetRecord(data);
    if (rec) { presets.set(rec.preset, rec); lastPresetAt = Date.now(); renderListSoon(); }
  } else if (cmd === REPLY.DUMP) {
    const dump = parsePresetDump(data);
    if (!dump) return;
    state.modules = dump.modules;
    state.exp = dump.exp;
    $('preset').value = dump.preset;
    state.name = presets.get(dump.preset)?.name ?? state.name;
    page = dump.page;
    render();
  } else if (mod >= 0 && mod < MODULES.length && data.length >= MODULE_WORDS[mod] * 2) {
    state.modules[mod] = readWords(data, data.length - MODULE_WORDS[mod] * 2, MODULE_WORDS[mod]);
    render();
  } else if (cmd === REPLY.PRESET) {
    $('preset').value = data[0];
    setUnsaved(false);
    renderList();
    readCurrent();
  } else if (cmd === REPLY.EXP && data.length >= 6) {
    [state.exp.VOL_SWITCH, state.exp.VOL_MIN, state.exp.VOL_MAX] = readWords(data, 0, 3);
    render();
  } else if (cmd === REPLY.INPUT_LEVEL || cmd === REPLY.OTG_LEVEL) {
    sys[cmd === REPLY.INPUT_LEVEL ? 'input' : 'otg'] = data[0];
    render();
  }
}

// Global (not per preset) levels; unknown until the pedal reports them.
const sys = { input: null, otg: null };

// Connect button: green with the pedal's name as tooltip once the pedal answered.
function showConnected(name) {
  $('connect').classList.toggle('connected', !!name);
  $('connect').title = name ? `Connected to ${name} (click to reconnect)` : 'Connect to the pedal over USB';
}

async function connect() {
  const [d] = await navigator.hid.requestDevice({ filters: [{ vendorId: VID, productId: PID }] });
  if (!d) return;
  if (!d.opened) await d.open();
  device = d;
  device.addEventListener('inputreport', onReport);
  status('waiting for the pedal…');
  send(CMD.CONNECT);           // pedal answers REPLY.INFO, then we read the current preset
}

const readCurrent = () => send(CMD.READ_CURRENT, [0]);

// ---------- all presets: list, backup, restore ----------
const PRESET_COUNT = 200;
const presets = new Map();   // preset nr -> { preset, name, modules, exp }
let lastPresetAt = 0;
let busy = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const waiters = [];
function waitFor(cmd, ms) {
  return new Promise((resolve, reject) => {
    const w = { cmd, resolve };
    waiters.push(w);
    setTimeout(() => {
      const i = waiters.indexOf(w);
      if (i >= 0) { waiters.splice(i, 1); reject(new Error(`no answer from the pedal (cmd ${cmd.toString(16)})`)); }
    }, ms);
  });
}

async function exclusive(label, job) {
  if (busy || !device) return;
  busy = true;
  document.querySelectorAll('.needs-idle').forEach((b) => { b.disabled = true; });
  try { await job(); } catch (e) { status(`${label} failed: ${e.message}`, 'err'); console.error(e); }
  busy = false;
  document.querySelectorAll('.needs-idle').forEach((b) => { b.disabled = false; });
}

// Like the official app: NAMES -> pedal sends IR names -> READ_ALL -> pedal streams every preset.
// Whatever is missing after the stream goes quiet is fetched one by one.
async function doReadAll() {
  presets.clear();
  renderList();
  status('reading presets…');
  lastPresetAt = Date.now();
  send(CMD.NAMES, [0]);
  while (Date.now() - lastPresetAt < 1500) await sleep(200);
  for (let n = 1; n <= PRESET_COUNT; n++) {
    if (presets.has(n)) continue;
    status(`reading preset ${n}…`);
    send(CMD.READ_PRESET, [n]);
    await waitFor(REPLY.PRESET_DATA_ONE, 1500);
  }
  status(`${presets.size} presets read`, 'ok');
  readCurrent();
}
const readAllPresets = () => exclusive('reading presets', doReadAll);

function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  el('a', { href: URL.createObjectURL(blob), download: filename }).click();
}

function backup() {
  if (presets.size < PRESET_COUNT) return status('not all presets read yet: read all presets first (list icon above the preset list)', 'err');
  downloadJson({
    format: 'dnafx-git-core-backup', version: 1, created: new Date().toISOString(),
    presets: [...presets.values()].sort((a, b) => a.preset - b.preset),
  }, `dnafx-backup-${new Date().toISOString().slice(0, 10)}.json`);
  backedUp = true;
  $('clear').disabled = false;
}

// Clearing is only allowed after a backup in this session.
let backedUp = false;

function validRecord(p) {
  return Number.isInteger(p?.preset) && p.preset >= 1 && p.preset <= PRESET_COUNT && typeof p.name === 'string'
    && Array.isArray(p.modules) && p.modules.length === MODULES.length
    && p.modules.every((w, i) => Array.isArray(w) && w.length === MODULE_WORDS[i] && w.every((v) => Number.isInteger(v) && v >= 0 && v <= 0xffff))
    && p.exp && typeof p.exp === 'object';
}

// P001-P150 are factory presets (manual 6.1); only P151-P200 may be written.
// Every write to the pedal goes through writePreset, so this is the one guard.
const USER_FIRST = 151;
const isUserPreset = (n) => Number.isInteger(n) && n >= USER_FIRST && n <= PRESET_COUNT;

async function writePreset(slot, sound) {
  if (!isUserPreset(slot)) throw new Error(`P${String(slot).padStart(3, '0')} is a factory preset and is never overwritten`);
  send(CMD.WRITE_PRESET, buildPresetRecord(slot, sound));
  await waitFor(REPLY.WRITE_OK, 3000);
  presets.set(slot, { preset: slot, name: sound.name.slice(0, 14), modules: structuredClone(sound.modules), exp: { ...sound.exp } });
}

const restore = (file) => exclusive('restore', async () => {
  const data = JSON.parse(await file.text());
  if (data.format !== 'dnafx-git-core-backup') throw new Error('this is not a backup from this app');
  if (!data.presets.every(validRecord)) throw new Error('backup contains invalid presets, nothing sent');
  const list = data.presets.filter((p) => isUserPreset(p.preset));
  if (!list.length) throw new Error('backup contains no user presets (P151-P200)');
  const skipped = data.presets.length - list.length;
  if (!confirm(`Overwrite user presets P151-P200 with this backup (${list.length} presets)?`
    + (skipped ? `\n${skipped} factory presets in the backup will be skipped.` : ''))) return;
  for (const [i, p] of list.entries()) {
    status(`restoring ${i + 1}/${list.length}…`);
    await writePreset(p.preset, p);
  }
  await doReadAll();
  status(`${list.length} presets restored and read again`, 'ok');
});

// Store the sound in the editor in a user slot and switch the pedal to it.
const saveTo = (slot) => exclusive('save', async () => {
  status(`saving to P${slot}…`);
  await writePreset(slot, state);
  selectPreset(slot);
  status(`saved to P${slot}`, 'ok');
});

// A stored preset (e.g. a factory one) as the starting point in a user slot.
const copyPreset = (from, slot) => exclusive('copy', async () => {
  const p = presets.get(from), old = presets.get(slot)?.name;
  if (!p) throw new Error(`P${from} has not been read yet`);
  if (old && old !== 'EMPTY' && !confirm(`Overwrite P${slot} (${old}) with ${p.name}?`)) return;
  await writePreset(slot, p);
  selectPreset(slot);
  status(`P${from} copied to P${slot}`, 'ok');
});

// Unsaved changes: a bar with "Save" (current user preset, else the chosen target) and "Revert".
let unsaved = false;
const saveSlot = () => (isUserPreset(+$('preset').value) ? +$('preset').value : +$('target').value);
function setUnsaved(v) {
  unsaved = v;
  $('unsaved').hidden = !v;
  if (!v) return;
  const n = saveSlot(), cur = +$('preset').value;
  $('quickSave').textContent = `Save to P${n}`;
  $('unsavedText').textContent = n === cur ? `Changed: ${state.name}` : `P${String(cur).padStart(3, '0')} is a factory preset, saving goes to P${n}`;
}

// Neutral preset, same values as the official app's Empty.phb: every module off.
const EMPTY_PRESET = phbToState({
  fileInfo: { preset_name: 'EMPTY' },
  Exp: { FUN_SWITCH: 0, MODULE_CTRL: 0, PARA_CTRL: 1, VOL_MAX: 100, VOL_MIN: 0, VOL_SWITCH: 0 },
  effectModule: {
    'FX/COMP': { SWITCH: 0, TYPE: 0, Data: { Q: 50, POSITION: 50, PEAK: 50, LEVEL: 50 } },
    'DS/OD': { SWITCH: 0, TYPE: 0, Data: { VOLUME: 50, TONE: 50, GAIN: 50 } },
    AMP: { SWITCH: 0, TYPE: 0, Data: { GAIN: 50, BASS: 50, MID: 50, TREBLE: 50, PRES: 50, MST: 50 } },
    CAB: { SWITCH: 0, TYPE: 0, Data: { TUBE: 0, MIC: 1, CENTER: 20, DISTANCE: 35 } },
    'NS GATE': { SWITCH: 0, TYPE: 0, Data: { THRES: 20 } },
    EQ: { SWITCH: 0, TYPE: 0, Data: { '100Hz': 16, '250Hz': 16, '630Hz': 16, '1.6KHz': 16, '4KHz': 16 } },
    MOD: { SWITCH: 0, TYPE: 0, Data: { RATE: 50, LEVEL: 50, DEPTH: 50 } },
    DELAY: { SWITCH: 0, TYPE: 0, Data: { LEVEL: 20, 'F.BACK': 20, TIME: 600, 'SUB-D': 1 } },
    REVERB: { SWITCH: 0, TYPE: 0, Data: { 'P.DELAY': 80, LEVEL: 25, DECAY: 40, TONE: 40 } },
  },
}, defs);

const clearUserPresets = () => exclusive('clear', async () => {
  if (!backedUp) throw new Error('make a backup first');
  if (!confirm(`Clear all user presets P${USER_FIRST}-P${PRESET_COUNT} (everything off, name EMPTY)?\n`
    + 'You can bring them back with Restore and your backup.')) return;
  for (let n = USER_FIRST; n <= PRESET_COUNT; n++) {
    status(`clearing P${n}…`);
    await writePreset(n, EMPTY_PRESET);
    renderListSoon();
  }
  status(`P${USER_FIRST}-P${PRESET_COUNT} cleared`, 'ok');
  readCurrent();
});

const clearPreset = (n) => exclusive('clear', async () => {
  if (!backedUp) throw new Error('make a backup first');
  if (!confirm(`Clear P${n} ${presets.get(n)?.name ?? ''} (everything off, name EMPTY)?`)) return;
  await writePreset(n, EMPTY_PRESET);
  renderList();
  status(`P${n} cleared`, 'ok');
  if (n === +$('preset').value) readCurrent();
});

// Right-click menu on the preset list.
function showMenu(e, n) {
  e.preventDefault();
  const item = (text, fn, disabled = false) => {
    const b = el('button', { textContent: text, disabled });
    b.onclick = () => { hideMenu(); fn(); };
    return b;
  };
  const items = isUserPreset(n)
    ? [item(`Save current sound to P${n}`, () => saveTo(n), !device),
       item(backedUp ? `Clear P${n}` : `Clear P${n} (backup first)`, () => clearPreset(n), !device || !backedUp)]
    : [item(`Copy to P${$('target').value}`, () => copyPreset(n, +$('target').value), !device || !presets.has(n)),
       item(`P${String(n).padStart(3, '0')} is a factory preset (protected)`, () => {}, true)];
  const m = $('menu');
  m.replaceChildren(...items);
  m.hidden = false;
  m.style.left = `${Math.min(e.clientX, innerWidth - m.offsetWidth - 8)}px`;
  m.style.top = `${Math.min(e.clientY, innerHeight - m.offsetHeight - 8)}px`;
}
const hideMenu = () => { $('menu').hidden = true; };
addEventListener('click', (e) => { if (!$('menu').contains(e.target)) hideMenu(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') hideMenu(); });
addEventListener('scroll', hideMenu, true);

function renderTargets() {
  // Follow the selected preset when it is a user preset, otherwise keep the chosen target.
  const t = $('target'), cur = +$('preset').value;
  const keep = isUserPreset(cur) ? String(cur) : (t.value || String(USER_FIRST));
  t.replaceChildren(...Array.from({ length: PRESET_COUNT - USER_FIRST + 1 }, (_, k) => {
    const n = USER_FIRST + k;
    return el('option', { value: n, textContent: `P${n} ${presets.get(n)?.name ?? ''}` });
  }));
  t.value = keep;
}

function sendModule(i) {
  if (!unsaved) setUnsaved(true);
  if (page !== 6 + i) { send(CMD.PAGE, [6 + i, 0]); page = 6 + i; }
  send(CMD.MODULE_BASE + i, words(state.modules[i]));
}

// Coalesce fast slider moves: max one module write per animation frame.
const dirty = new Set();
function changed(i) {
  if (dirty.size === 0) requestAnimationFrame(() => { dirty.forEach(sendModule); dirty.clear(); });
  dirty.add(i);
}

function sendExp() {
  if (!unsaved) setUnsaved(true);
  const e = state.exp;
  send(CMD.FUNCTION, words([e.MODULE_CTRL, e.PARA_CTRL, e.FUN_SWITCH]));
  send(CMD.EXP_VOL, words([e.VOL_SWITCH, e.VOL_MIN, e.VOL_MAX]));
}

function sendAll() { MODULES.forEach((_, i) => sendModule(i)); sendExp(); }

// ---------- UI ----------
function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}

function expCard() {
  const e = state.exp;
  const card = el('section', { className: 'card exp' });
  const num = (k, min, max, label = k) => {
    const i = el('input', { type: 'number', min, max, value: e[k] });
    i.onchange = () => { e[k] = Math.min(max, Math.max(min, +i.value | 0)); sendExp(); drawBoard(); };
    card.append(el('div', { className: 'p' }, el('span', { textContent: label }), i));
  };
  const sel = (k, opts, label) => {
    const s = el('select', {}, ...opts.map((t, v) => el('option', { value: v, textContent: t })));
    s.value = e[k];
    s.onchange = () => { e[k] = +s.value; sendExp(); drawBoard(); };
    card.append(el('div', { className: 'p' }, el('span', { textContent: label }), s));
  };
  sel('VOL_SWITCH', ['off', 'on'], 'Volume');
  num('VOL_MIN', 0, 100, 'Vol. min');
  num('VOL_MAX', 0, 100, 'Vol. max');
  sel('FUN_SWITCH', ['off', 'on'], 'Function');
  sel('MODULE_CTRL', MODULES, 'Module');
  num('PARA_CTRL', 0, 63, 'Parameter #');
  return card;
}

// Preset volume = AMP master (MST, slot 5 -> word 7). The MASTER knob on the pedal is analog.
const AMP = MODULES.indexOf('AMP'), MST = 7;

// Module shown in the popup (and outlined on the board).
let selected = -1;

function drawBoard() {
  renderBoard($('board'), {
    state, defs, selected,
    onSelect: (i, open) => { selected = i; if (open) { drawPedal(); $('pedal').showModal(); drawBoard(); } },
    onChange: (i, done) => { changed(i); if (done) render(); },
    sys,
    onSys: (k, v) => { sys[k] = v; send(k === 'input' ? CMD.INPUT_LEVEL : CMD.OTG_LEVEL, [v, 0]); },
    onExp: () => { selected = 'exp'; drawPedal(); $('pedal').showModal(); },
    onListen: () => openListen(true),
  });
}

function drawPedal() {
  if (selected === 'exp') {
    $('pedalTitle').textContent = 'EXPRESSION PEDAL';
    $('pedalBody').replaceChildren(expCard());
    return;
  }
  if (selected < 0) return;
  $('pedalTitle').textContent = MODULES[selected];
  renderPedal($('pedalBody'), {
    state, defs, i: selected,
    // Type or on/off: redraw the popup too. Knob drags redraw only the board.
    onChange: (redraw, done = true) => { changed(selected); if (redraw) render(); else if (done) drawBoard(); },
  });
}

function render() {
  drawBoard();
  if ($('pedal').open) drawPedal();
  $('name').value = state.name;
  $('vol').value = state.modules[AMP][MST];
  $('volOut').textContent = state.modules[AMP][MST];
}

function renderList() {
  const current = +$('preset').value;
  $('list').replaceChildren(...Array.from({ length: PRESET_COUNT }, (_, k) => {
    const n = k + 1;
    const b = el('button', { className: `${n === current ? 'cur' : ''}${isUserPreset(n) ? '' : ' sys'}`, textContent: `${String(n).padStart(3, '0')} ${presets.get(n)?.name ?? '…'}` });
    b.onclick = () => selectPreset(n);
    b.oncontextmenu = (e) => showMenu(e, n);
    return b;
  }));
  $('list').querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  renderTargets();
}

let listPending = false;
function renderListSoon() {
  if (listPending) return;
  listPending = true;
  setTimeout(() => { listPending = false; renderList(); }, 250);
}

$('vol').oninput = () => {
  state.modules[AMP][MST] = +$('vol').value;
  changed(AMP);
  render();
};

// ---------- wiring ----------
function selectPreset(n) {
  n = Math.min(200, Math.max(1, n | 0));
  $('preset').value = n;
  setUnsaved(false);
  renderList();
  send(CMD.SELECT_PRESET, [n]);
  page = null;
  readCurrent();
}

$('pedal').onclick = (e) => { if (e.target === $('pedal')) $('pedal').close(); };   // click on backdrop
$('pedalClose').onclick = () => $('pedal').close();
$('pedal').onclose = () => { selected = -1; drawBoard(); };
$('side').onclick = () => localStorage.setItem('noside', document.body.classList.toggle('noside') ? '1' : '');
document.body.classList.toggle('noside', !!localStorage.getItem('noside'));
$('connect').onclick = () => connect().catch((e) => status(`connect failed: ${e.message}`, 'err'));
$('prev').onclick = () => selectPreset(+$('preset').value - 1);
$('next').onclick = () => selectPreset(+$('preset').value + 1);
$('preset').onchange = () => selectPreset(+$('preset').value);
$('read').onclick = readCurrent;
$('name').oninput = () => { state.name = $('name').value; setUnsaved(true); };
$('quickSave').onclick = () => saveTo(saveSlot());
$('revert').onclick = () => selectPreset(+$('preset').value);   // pedal reloads the stored preset
$('save').onclick = () => saveTo(+$('target').value);
$('readAll').onclick = readAllPresets;
$('clear').onclick = clearUserPresets;
$('backup').onclick = backup;
$('restore').onclick = () => $('restoreFile').click();
$('restoreFile').onchange = () => {
  const f = $('restoreFile').files[0];
  $('restoreFile').value = '';
  if (f) restore(f);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0];
  if (!f) return;
  try {
    state = phbToState(JSON.parse(await f.text()), defs);
    render();
    sendAll();
  } catch (e) { status(`cannot read file: ${e.message}`, 'err'); }
  $('file').value = '';
};
$('export').onclick = () => downloadJson(stateToPhb(state, defs), `${state.name || 'preset'}.phb`);

if (!('hid' in navigator)) { $('nohid').hidden = false; $('connect').disabled = true; }
else navigator.hid.addEventListener('disconnect', (e) => {
  if (e.device === device) { device = null; showConnected(''); status('disconnected', 'err'); }
});

initAssistant({
  defs, basedOn, status,
  getState: () => state,
  setState: (s) => { state = s; render(); sendAll(); },
  getLibrary: () => (presets.size ? library(presets, defs) : null),
});

initFavorites($('favs'), {
  getSound: () => state,
  load: (sound) => { state = sound; render(); sendAll(); status(`favorite "${sound.name}" loaded`, 'ok'); },
  download: downloadJson, status,
});
initListen({ connected: () => !!device, getState: () => state, sendModule, isUnsaved: () => unsaved, setUnsaved, otgLevel: () => sys.otg });
render();
renderList();
