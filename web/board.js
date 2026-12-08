// Pedalboard view (design: "DNAfx GiT Core — Signal chain als pedalboard").
// Amp cabinet on top, the 9 modules as stompboxes with patch cables, bypassed ones skipped.
import { MODULES } from './protocol.js';
import { rawRange, display } from './model.js';

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const css = (n, s) => { n.style.cssText = s; return n; };

// Cabinet looks per amp family: tolex, panel, piping, knob, grille. Generic styling, no logos.
const DARK = { knob: '#121212', mark: '#f1f1f1', jewel: '#e0352b' };
const WEAVE = (a, b) => `repeating-linear-gradient(45deg, ${a} 0 2px, ${b} 2px 4px)`;
const BASKET = (a, b) => `repeating-linear-gradient(0deg, ${a} 0 3px, ${b} 3px 6px), repeating-linear-gradient(90deg, rgba(0,0,0,.14) 0 3px, transparent 3px 6px)`;
const GOLD = { knob: '#d8b75c', mark: '#1a1408', jewel: '#e0352b' };
const LOOKS = {
  blackface: { ...DARK, tolex: '#151515', edge: '#151515', panel: 'linear-gradient(#262626, #0e0e0e)', ink: '#ececec', piping: '#a7abb0', grille: WEAVE('#c3c7cc', '#9ea3a9') },
  tweed: { ...DARK, tolex: 'repeating-linear-gradient(55deg, #cfae70 0 3px, #a8834a 3px 5px, #dcc086 5px 8px)', edge: '#b8945a', panel: 'linear-gradient(#eceef0, #9da2a8)', ink: '#2a1d0e', piping: '#5b3b1f', grille: 'repeating-linear-gradient(90deg, #6b4a2a 0 2px, #8a6a3e 2px 4px)' },
  blonde: { ...DARK, tolex: '#e9dcc0', edge: '#e9dcc0', panel: 'linear-gradient(#262626, #0e0e0e)', ink: '#eaeaea', piping: '#f5efe0', grille: WEAVE('#5a1f1d', '#74302b') },
  british: { ...GOLD, tolex: '#161414', edge: '#161414', panel: 'linear-gradient(#e3bf66, #ad8634)', ink: '#1d1608', piping: '#ece6d6', grille: 'repeating-linear-gradient(45deg, #2a241d 0 3px, #3a3229 3px 6px)' },
  plexi: { ...GOLD, tolex: '#171513', edge: '#171513', panel: 'linear-gradient(#f2dc92, #c9a24a)', ink: '#1d1608', piping: '#ece6d6', grille: BASKET('#bcb198', '#8e846e') },
  engl: { ...DARK, tolex: '#121212', edge: '#121212', panel: 'linear-gradient(#d4d7db, #8f959c)', ink: '#101010', piping: '#2a2a2a', grille: WEAVE('#1c1c1c', '#2a2a2a') },
  mark: { ...DARK, tolex: '#141414', edge: '#141414', panel: 'linear-gradient(#202020, #0a0a0a)', ink: '#d9d9d9', piping: '#3c3c3c', grille: 'repeating-linear-gradient(45deg, transparent 0 4px, #8f6d3c 4px 5px), repeating-linear-gradient(-45deg, #c7a36a 0 4px, #8f6d3c 4px 5px)' },
  plate: { ...DARK, jewel: '#ff3b30', tolex: '#0e0e0e', edge: '#0e0e0e', panel: 'repeating-linear-gradient(60deg, rgba(255,255,255,.35) 0 3px, transparent 3px 11px), linear-gradient(#cfd3d7, #858b92)', ink: '#121212', piping: '#2b2b2b', grille: 'repeating-linear-gradient(0deg, #141414 0 2px, #1f1f1f 2px 4px)' },
  orange: { ...DARK, tolex: '#e8731f', edge: '#e8731f', panel: 'linear-gradient(#f6f3ea, #d9d3c3)', ink: '#d9661a', piping: '#f1ece0', grille: BASKET('#d2c7ab', '#a99d80') },
  chrome: { ...DARK, tolex: '#121212', edge: '#121212', panel: 'linear-gradient(#f4f6f8, #9aa1a8 50%, #e8ebee)', ink: '#111111', piping: '#2a2a2a', grille: WEAVE('#161616', '#232323') },
  drz: { knob: '#2b1d14', mark: '#efe6cf', jewel: '#e0352b', tolex: '#2c2620', edge: '#2c2620', panel: 'linear-gradient(#efe6cf, #cdbf9f)', ink: '#2c2620', piping: '#cdbf9f', grille: WEAVE('#8e8a80', '#6e6a62') },
  jetcity: { ...DARK, tolex: '#141414', edge: '#141414', panel: 'linear-gradient(#2b2b2b, #111111)', ink: '#e8e8e8', piping: '#b0262a', grille: WEAVE('#1a1a1a', '#262626') },
  jazz: { knob: '#d7dade', mark: '#111111', jewel: '#e0352b', tolex: '#151515', edge: '#151515', panel: 'linear-gradient(#1e1e1e, #0c0c0c)', ink: '#f2f2f2', piping: '#3a3a3a', grille: 'repeating-linear-gradient(90deg, #a2a6aa 0 1px, #bcc0c4 1px 3px)' },
  copper: { knob: '#e2d9c6', mark: '#2a1a0e', jewel: '#e0352b', tolex: '#1c1a17', edge: '#1c1a17', panel: 'linear-gradient(#bb7743, #7a4523)', ink: '#f6ebdc', piping: '#ebe3cf', grille: 'repeating-linear-gradient(45deg, transparent 0 7px, #9a7040 7px 9px), repeating-linear-gradient(-45deg, #4f3220 0 7px, #9a7040 7px 9px)' },
  hiwatt: { ...DARK, tolex: '#151515', edge: '#151515', panel: 'linear-gradient(#3a3d40, #24272a)', ink: '#f2f2f2', piping: '#c8cbcf', grille: 'repeating-linear-gradient(0deg, #9ca0a4 0 2px, #7d8186 2px 4px)' },
  peavey: { ...DARK, tolex: '#121212', edge: '#121212', panel: 'linear-gradient(#2a2a2a, #101010)', ink: '#d9d9d9', piping: '#5c5c5c', grille: WEAVE('#191919', '#262626') },
  falcon: { knob: '#efe4c9', mark: '#2a1d0e', jewel: '#2fbf6b', tolex: 'linear-gradient(#efe4c9 0 55%, #b07a48 55%)', edge: '#b07a48', panel: 'linear-gradient(#222222, #0d0d0d)', ink: '#efe4c9', piping: '#efe4c9', grille: WEAVE('#3d2a1c', '#54402d') },
  tworock: { ...DARK, tolex: '#5a1d22', edge: '#5a1d22', panel: 'linear-gradient(#e2e5e8, #a5abb2)', ink: '#3a1418', piping: '#d8c9a6', grille: WEAVE('#2f2a25', '#3d3730') },
  evh: { ...DARK, jewel: '#3aa0ff', tolex: '#0f0f0f', edge: '#0f0f0f', panel: 'linear-gradient(#3a3a3a, #141414)', ink: '#ffffff', piping: '#8a8a8a', grille: 'repeating-linear-gradient(90deg, #161616 0 2px, #232323 2px 4px)' },
  blackstar: { knob: '#151515', mark: '#cfb46a', jewel: '#e0352b', tolex: '#131313', edge: '#131313', panel: 'linear-gradient(#1c1c1c, #0b0b0b)', ink: '#cfb46a', piping: '#cfb46a', grille: WEAVE('#1a1a1a', '#252525') },
  diezel: { ...DARK, jewel: '#2f7dff', tolex: '#101010', edge: '#101010', panel: 'linear-gradient(#cfd3d8, #868c93)', ink: '#10141a', piping: '#1c1c1c', grille: WEAVE('#141414', '#1e1e1e') },
  koch: { knob: '#e6c9a0', mark: '#2b1a1a', jewel: '#ffb02e', tolex: '#1a1414', edge: '#1a1414', panel: 'linear-gradient(#2b1a1a, #120a0a)', ink: '#e6c9a0', piping: '#8a5a3a', grille: 'repeating-linear-gradient(0deg, #3a2a22 0 2px, #4a372c 2px 4px)' },
  wood: { knob: '#4a2e16', mark: '#efe6d2', jewel: '#2fbf6b', tolex: 'repeating-linear-gradient(92deg, #a8713f 0 6px, #bf8650 6px 9px, #9a6536 9px 16px)', edge: '#a8713f', panel: 'linear-gradient(#efe6d2, #d6c8a8)', ink: '#4a2e16', piping: '#6b4423', grille: WEAVE('#4a3a2a', '#5c4a37') },
};

// Per type index (manual ch. 7): [family, "based on"]. Types past the list fall back to peavey.
const AMPS = [
  ['blackface', 'Fender ’65 Deluxe Reverb'], ['blackface', 'Fender ’65 Twin Reverb'], ['tweed', 'Fender ’59 Bassman'], ['blonde', 'Fender Super-Sonic'],
  ['tweed', 'Fender Blues Deluxe (clean)'], ['tweed', 'Fender Blues Deluxe'], ['british', 'Marshall JCM800'], ['british', 'Marshall JCM900'], ['plexi', 'Marshall Plexi 100'],
  ['engl', 'Engl E650 (clean)'], ['engl', 'Engl E650 (distortion)'], ['engl', 'Engl E645 Powerball (clean)'], ['engl', 'Engl E645 Powerball (distortion)'],
  ['engl', 'Engl EN650 Blackmore (clean)'], ['engl', 'Engl EN650 Blackmore (distortion)'],
  ['mark', 'Mesa/Boogie Mark III (clean)'], ['mark', 'Mesa/Boogie Mark III (distortion)'], ['mark', 'Mesa/Boogie Mark V (clean)'], ['mark', 'Mesa/Boogie Mark V (distortion)'],
  ['plate', 'Mesa/Boogie Triple Rectifier (clean)'], ['plate', 'Mesa/Boogie Triple Rectifier (distortion)'],
  ['orange', 'Orange Rockerverb (clean)'], ['orange', 'Orange Rockerverb (distortion)'], ['orange', 'Orange AD30'], ['orange', 'Orange OR50'],
  ['chrome', 'Soldano SLO-100 (crunch)'], ['chrome', 'Soldano SLO-100 (distortion)'], ['drz', 'Dr. Z Maz 18 Jr'], ['drz', 'Dr. Z Z-Wreck'],
  ['jetcity', 'Jet City JCA100H (clean)'], ['jetcity', 'Jet City JCA100H (overdrive)'], ['jazz', 'Roland JC-120'],
  ['copper', 'Vox AC30 (clean)'], ['copper', 'Vox AC30 (overdrive)'], ['hiwatt', 'Hiwatt DR-103'], ['peavey', 'Peavey 5150 (clean)'], ['peavey', 'Peavey 5150 (distortion)'],
  ['falcon', 'Tone King Falcon (rhythm)'], ['falcon', 'Tone King Falcon (tweed)'], ['falcon', 'Tone King Falcon (lead)'],
  ['tworock', 'Two-Rock Coral (clean)'], ['tworock', 'Two-Rock Coral (overdrive)'], ['tworock', 'Two-Rock Cardiff'],
  ['evh', 'EVH 5150 (clean)'], ['evh', 'EVH 5150 (distortion)'], ['blackstar', 'Blackstar HT Stage 100 (clean)'], ['blackstar', 'Blackstar HT Stage 100 (distortion)'],
  ['diezel', 'Diezel Hagen (clean)'], ['diezel', 'Diezel Hagen (overdrive)'], ['diezel', 'Diezel Hagen (distortion)'],
  ['koch', 'Koch Powertone (overdrive)'], ['koch', 'Koch Powertone (distortion)'],
  ['wood', 'Akoestische simulatie 1'], ['wood', 'Akoestische simulatie 2'], ['wood', 'Akoestische simulatie 3'],
];
const CABS = ['blackface', 'blackface', 'tweed', 'blonde', 'tweed', 'british', 'engl', 'engl', 'mark', 'plate', 'orange', 'orange', 'chrome', 'drz', 'drz', 'jazz',
  'copper', 'hiwatt', 'peavey', 'falcon', 'tworock', 'tworock', 'evh', 'blackstar', 'diezel', 'wood'];

// Enclosure [colour, ink] per effect type name; other types use their module's colour.
const PAINT = {
  'CRY WAH': ['#1b1b1b', '#e9e4d8'], '535 WAH': ['#1b1b1b', '#e9e4d8'], 'TALK WAH AH': ['#c43b2f', '#fff3e6'], 'TOUCH WAH': ['#6a3f8f', '#f3e9fb'],
  'YELLOW COMP': ['#e2b62a', '#1f1704'], 'BLUE COMP': ['#2b5fae', '#eef4ff'],
  'TUBE DR': ['#2d3136', '#f1ead6'], 808: ['#3f8a54', '#eef8f0'], 'BLACK RAT': ['#151515', '#f0f0f0'], 'GREY FAZE': ['#8b9097', '#111111'],
  MUFFY: ['#c9ccd0', '#8a1b20'], 'MTL ZONE': ['#1a1a1a', '#f08a24'], 'OBSESSIVE DIST': ['#ede7d6', '#1e1e1e'], 'GOLD CLON': ['#c9a24a', '#1f1606'],
  'NOISE KILLER': ['#2a2a2a', '#ffd24a'], 'INTEL REDUCER': ['#3a3f46', '#e8f0ff'], 'NOISE GATE': ['#f0c419', '#1a1a1a'],
  'METAL EQ': ['#1a1a1a', '#e0e0e0'], PHASER: ['#e46f1e', '#1f0e02'], FLANGER: ['#7a4f9e', '#f6effb'], 'PITCH SHIFT': ['#c42a2a', '#ffffff'],
  ROTARY: ['#7a4a26', '#f5e6d3'], 'ANA-CHORUS': ['#5fa8c9', '#0c2230'],
  DIGITAL: ['#e9eaec', '#1a2a44'], ANALOG: ['#4d6a3a', '#eef5e6'], TAPE: ['#d8c7a0', '#3a2612'], REVERSE: ['#2aa3a0', '#062625'], PINGPONG: ['#2f6f9e', '#edf5fb'],
  ROOM: ['#3c7f78', '#eef8f6'], HALL: ['#1f3a63', '#e6eefb'], PLATE: ['#b9bec4', '#1a1a1a'], SPRING: ['#d9b12f', '#1f1704'],
};
const MODULE_PAINT = { 'FX/COMP': ['#6a3f8f', '#f3e9fb'], 'DS/OD': ['#3f8a54', '#eef8f0'], 'NS GATE': ['#3a3f46', '#e8f0ff'], EQ: ['#c7cbd0', '#151515'],
  MOD: ['#e46f1e', '#1f0e02'], DELAY: ['#2f6f9e', '#edf5fb'], REVERB: ['#1f3a63', '#e6eefb'] };

const W = 112, G = 26, PORT = 76, PH = 296, EXPW = 112, AW = 64;   // AW: slim AMP link (the amp itself is drawn above)   // stompbox geometry (px), shared with the cable paths
const SHEEN = 'linear-gradient(160deg, rgba(255,255,255,.22), rgba(255,255,255,0) 35%, rgba(0,0,0,.28))';
const ampLook = (t) => LOOKS[AMPS[t]?.[0] ?? 'peavey'];
// Brand of the amp a family is modelled on (text only, no logos).
const BRANDS = { blackface: 'Fender', tweed: 'Fender', blonde: 'Fender', british: 'Marshall', plexi: 'Marshall', engl: 'Engl', mark: 'Mesa/Boogie',
  plate: 'Mesa/Boogie', orange: 'Orange', chrome: 'Soldano', drz: 'Dr. Z', jetcity: 'Jet City', jazz: 'Roland', copper: 'Vox', hiwatt: 'Hiwatt',
  peavey: 'Peavey', falcon: 'Tone King', tworock: 'Two-Rock', evh: 'EVH', blackstar: 'Blackstar', diezel: 'Diezel', koch: 'Koch', wood: 'Akoestisch' };
const brandOf = (fam) => BRANDS[fam] ?? '';
// "Marshall JCM800" -> "JCM800"
const modelOf = (origin, brand) => (origin.startsWith(brand) ? origin.slice(brand.length).trim() : origin);
const AMP = MODULES.indexOf('AMP'), CAB = MODULES.indexOf('CAB');

// What a type is modelled on (amps and cabinets only), for the sound assistant.
export function basedOn(module, k) {
  if (module === 'AMP') return AMPS[k]?.[1] ?? '';
  if (module === 'CAB') return CABS[k] ? `${brandOf(CABS[k])} cab` : '';
  return '';
}
// New type: keep values that fit its ranges, reset the rest to the minimum.
function setType(state, defs, i, k) {
  const w = state.modules[i];
  w[1] = k;
  for (const p of typeOf(state, defs, i).params) {
    const [lo, hi] = rawRange(p);
    if (w[2 + p.slot] < lo || w[2 + p.slot] > hi) w[2 + p.slot] = lo;
  }
}
const typeOf = (state, defs, i) => defs[MODULES[i]][state.modules[i][1]] ?? defs[MODULES[i]][0];

// Enclosure of module i: background, ink, edge, knob look, dark name chip, brand line.
function paint(state, defs, i) {
  const w = state.modules[i], t = typeOf(state, defs, i);
  if (i === AMP || i === CAB) {
    const fam = i === AMP ? AMPS[w[1]]?.[0] : CABS[w[1]];
    const lk = LOOKS[fam ?? 'peavey'];
    return { bg: i === AMP ? lk.panel : lk.grille, ink: i === AMP ? lk.ink : '#f6f6f6', edge: lk.edge, knob: lk, chip: i === CAB, brand: brandOf(fam) };
  }
  const [bg, ink] = PAINT[t.name] ?? MODULE_PAINT[MODULES[i]];
  return { bg, ink, edge: '', knob: { knob: null, mark: '#f4f4f4' }, chip: false, brand: '' };
}

const TOUCH_TRAVEL = 160, DEAD_ZONE = 10;   // px of finger travel for the full range of a knob; px before it starts turning
// A round knob with an invisible range input on top; dragging sideways turns it.
function knob(p, w, idx, size, look, onChange) {
  const [lo, hi] = rawRange(p);
  const turn = () => `rotate(${((w[idx] - lo) / Math.max(1, hi - lo)) * 270 - 135}deg)`;
  const mark = css(el('span'), `width:${size > 40 ? 4 : 2}px;height:${size * 0.3}px;margin-top:2px;border-radius:2px;background:${look.mark}`);
  const face = css(el('div', {}, mark), `width:${size}px;height:${size}px;border-radius:50%;display:flex;justify-content:center;box-shadow:0 3px 5px rgba(0,0,0,.5);transform:${turn()};background:`
    + (look.knob ? `radial-gradient(circle at 50% 35%, rgba(255,255,255,.35), rgba(255,255,255,0) 50%), ${look.knob}` : 'radial-gradient(circle at 50% 40%, #f4f4f4 0 30%, #a9aeb4 34% 40%, #161616 43%)'));
  const out = el('output', { textContent: display(p, w[idx]) });
  const input = el('input', { type: 'range', min: lo, max: hi, value: w[idx], ariaLabel: p.name, title: p.name });
  input.oninput = () => { w[idx] = +input.value; face.style.transform = turn(); out.textContent = display(p, w[idx]); onChange(false); };
  input.onchange = () => onChange(true);
  const wrap = el('div', { className: 'knob' }, el('span', { className: 'kl', textContent: p.name }), face, out, input);
  // Touch: drag sideways to turn (iOS only moves a range input from its thumb, which is invisible here). Vertical
  // swipes scroll the page (touch-action: pan-y), and a knob only turns after DEAD_ZONE px, so scrolling never turns it.
  wrap.onpointerdown = (e) => {
    if (e.pointerType === 'mouse') return;   // the mouse uses the range input
    const x0 = e.clientX, v0 = w[idx];
    let turning = false;
    wrap.onpointermove = (m) => {
      const dx = m.clientX - x0;
      if (!turning && Math.abs(dx) < DEAD_ZONE) return;
      if (!turning) { turning = true; try { wrap.setPointerCapture(e.pointerId); } catch {} }   // keep the drag off the knob
      const v = Math.max(lo, Math.min(hi, Math.round(v0 + (dx - Math.sign(dx) * DEAD_ZONE) / TOUCH_TRAVEL * (hi - lo))));
      if (v !== +input.value) { input.value = v; input.oninput(); }
    };
    wrap.onpointerup = wrap.onpointercancel = () => { wrap.onpointermove = null; if (turning) onChange(true); };
  };
  return wrap;
}

// onChange(i, done): module i changed; done = the drag ended (time to redraw other views).
// sys = {input, otg} (global levels 0-21, null = unknown); onSys(key, value); onExp() opens the expression pedal;
// onListen() opens the tuner.
export function renderBoard(root, { state, defs, selected, onSelect, onChange, sys, onSys, onExp, onListen }) {
  const tOf = (i) => typeOf(state, defs, i);

  // --- amp cabinet ---
  const aw = state.modules[AMP], at = aw[1], look = ampLook(at);
  const ampSel = el('select', {}, ...defs.AMP.map((t, k) => el('option', { value: k, textContent: `${k + 1}. ${t.name}${AMPS[k] ? ' — ' + AMPS[k][1] : ''}` })));
  ampSel.value = at;
  ampSel.onchange = () => { setType(state, defs, AMP, +ampSel.value); onChange(AMP, true, true); };
  const panel = css(el('div', { className: 'panel' },
    css(el('div', { className: 'badge' }, el('b', { textContent: brandOf(AMPS[at]?.[0]) || tOf(AMP).name }),
      el('small', { textContent: AMPS[at] ? modelOf(AMPS[at][1], brandOf(AMPS[at][0])) : '' })), `color:${look.ink}`),
    ...tOf(AMP).params.map((p) => knob(p, aw, 2 + p.slot, 48, look, (done) => onChange(AMP, done))),
    css(el('span', { className: 'jewel' }), `background:${look.jewel};box-shadow:0 0 14px 3px ${aw[0] ? look.jewel : 'transparent'}`)),
  `background:${look.panel};box-shadow:inset 0 0 0 2px ${look.piping}, inset 0 -10px 18px rgba(0,0,0,.25);color:${look.ink}`);
  const cab = css(el('div', { className: 'cabinet' }, panel,
    css(el('div', { className: 'grille' }), `background:${look.grille};box-shadow:inset 0 0 0 3px ${look.piping}, inset 0 0 70px rgba(0,0,0,.55)`)),
  `background:${look.tolex};opacity:${aw[0] ? 1 : 0.55}`);
  const amp = el('section', { className: 'amp', ariaLabel: 'Amplifier' },
    el('label', {}, 'AMPLIFIER ', ampSel), el('div', { className: 'handle' }), cab,
    el('p', {}, el('b', { textContent: tOf(AMP).name }), ` · modelled on ${AMPS[at]?.[1] ?? 'unknown'}`));

  // --- stompboxes ---
  const boxes = MODULES.map((m, i) => {
    const w = state.modules[i], t = tOf(i);
    const sw = el('button', { className: 'foot', ariaLabel: w[0] ? `Bypass ${m}` : `Switch ${m} on`, ariaPressed: String(!!w[0]) });
    sw.onclick = () => { w[0] = w[0] ? 0 : 1; onChange(i, true, true); };
    if (i === AMP) {
      // The amp is shown big above; here only its place in the chain and its footswitch.
      const up = el('button', { className: 'up', title: 'The amp is shown above (step 3 in the chain)', ariaLabel: 'Edit amplifier' });
      up.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V5"/><path d="M6 11l6-6 6 6"/></svg>';
      up.onclick = () => onSelect(i, true);
      return el('div', { className: `amplink${w[0] ? '' : ' off'}` }, up, el('b', { textContent: 'AMP' }),
        el('div', { className: 'bottom' }, el('span', { className: `led${w[0] ? ' on' : ''}` }), sw));
    }
    const { bg, ink, edge, knob: kLook, chip, brand } = paint(state, defs, i);
    const shadow = `0 8px 0 rgba(0,0,0,.45), 0 14px 22px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.25)${edge ? `, inset 0 0 0 6px ${edge}` : ''}${i === selected ? ', 0 0 0 3px #0f1114, 0 0 0 6px #f2a93b' : ''}`;
    const knobs = css(el('div', { className: 'knobs' }, ...t.params.slice(0, 4).map((p) => knob(p, w, 2 + p.slot, 32, kLook, (done) => { onSelect(i, false); onChange(i, done); }))), `color:${ink}`);
    const name = el('button', { className: `chip${chip ? ' dark' : ''}`, ariaLabel: `Edit ${m} ${t.name}`, title: 'All knobs and type' },
      ...(brand ? [css(el('div', { className: 'br', textContent: brand }), `color:${ink}`)] : []),
      css(el('div', { className: 'nm', textContent: t.name }), `color:${ink}`));
    name.onclick = () => onSelect(i, true);
    return css(el('div', { className: `box${w[0] ? '' : ' off'}${i >= MODULES.indexOf('NS GATE') ? ' fxloop' : ''}` }, knobs, name,
      el('div', { className: 'bottom' }, el('span', { className: `led${w[0] ? ' on' : ''}` }), sw, css(el('span', { className: 'mod', textContent: m }), `color:${ink}`))),
    `background:${SHEEN}, ${bg};box-shadow:${shadow}`);
  });

  // Patch cables between bottom jacks; a bypassed pedal is skipped by a deeper loop.
  const wOf = (i) => (i === AMP ? AW : W);
  const left = (i) => PORT + G + MODULES.slice(0, i).reduce((x, _, j) => x + wOf(j) + G, 0);   // i = 9: OUT jack
  const jack = (i) => (i === AMP ? 16 : 22);
  const outX = (i) => (i < 0 ? PORT / 2 : left(i) + wOf(i) - jack(i));
  const inX = (i) => (i > 8 ? left(9) + PORT / 2 : left(i) + jack(i));
  const nodes = [-1, ...MODULES.map((_, i) => (state.modules[i][0] ? i : null)).filter((i) => i !== null), 9];
  const y0 = PH + 24;
  let cables = '', plugs = '';
  for (let n = 0; n < nodes.length - 1; n++) {
    const x1 = outX(nodes[n]), x2 = inX(nodes[n + 1]), d = nodes[n + 1] - nodes[n] > 1 ? 70 : 34;
    cables += `M${x1} ${y0} C${x1} ${y0 + d} ${x2} ${y0 + d} ${x2} ${y0} `;
    plugs += `M${x1} ${PH}v9M${x2} ${PH}v9`;
  }
  const rowW = left(9) + PORT + G + EXPW, rowH = y0 + 60;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', rowW); svg.setAttribute('height', rowH);
  svg.innerHTML = `<path d="${cables}" fill="none" stroke="rgba(0,0,0,.5)" stroke-width="10" transform="translate(0 5)"/>`
    + `<path d="${cables}" fill="none" stroke="#0c0c0d" stroke-width="7" stroke-linecap="round"/>`
    + `<path d="${cables}" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="1.5" transform="translate(-1.5 0)"/>`
    + `<path d="${plugs}" fill="none" stroke="#c6cace" stroke-width="8"/>`;
  // IN / OUT jacks with the pedal's global input and OTG output level (all presets).
  const LEVEL = { min: 0, max: 21, items: null, unit: '', perUnit: 1, offset: 0 };
  const port = (t, key, label, tip) => {
    const v = [sys?.[key] ?? 0];
    const k = knob({ ...LEVEL, name: label }, v, 0, 32, { knob: null, mark: '#f4f4f4' }, () => onSys?.(key, v[0]));
    k.title = tip;
    return el('div', { className: 'port' }, el('div', { className: 'plate' }, k, el('small', { textContent: 'all presets' })), el('span', { textContent: t }));
  };
  // OUT = the pedal's USB audio (OTG): what the computer hears, so it's the tuner's and recording's signal.
  // Its display shows the tuner's note (listen.js writes into #otgLcd) or MUTE when the level is 0.
  const usbOut = () => {
    const v = [sys?.otg ?? 0];
    const lcd = el('button', { id: 'otgLcd', className: 'lcd', title: 'Open the tuner', ariaLabel: 'Open the tuner' });
    const mark = () => { lcd.classList.toggle('mute', sys?.otg === 0); if (!lcd.dataset.live) lcd.textContent = sys?.otg === 0 ? 'MUTE' : 'TUNE'; };
    lcd.onclick = () => onListen?.();
    lcd.hidden = !globalThis.navigator?.mediaDevices?.getUserMedia;   // no audio over plain http (the Wi-Fi bridge): no tuner
    const k = knob({ ...LEVEL, name: 'LEVEL' }, v, 0, 32, { knob: null, mark: '#f4f4f4' }, () => { onSys?.('otg', v[0]); mark(); });
    k.title = 'USB audio level (OTG): what the computer hears, for the tuner and recording. Applies to all presets; 0 = silent';
    mark();
    return el('div', { className: 'port usb' }, el('div', { className: 'plate' }, el('b', { textContent: 'USB AUDIO' }), lcd, k,
      el('small', { textContent: 'tuner · recording' })), el('span', { textContent: 'OUT' }));
  };
  // Expression pedal: not in the audio path, so it stands apart after OUT.
  const e = state.exp, active = e.VOL_SWITCH || e.FUN_SWITCH;
  const expText = [e.VOL_SWITCH ? `volume ${e.VOL_MIN}-${e.VOL_MAX}` : '', e.FUN_SWITCH ? `${MODULES[e.MODULE_CTRL] ?? ''} #${e.PARA_CTRL}` : ''].filter(Boolean).join(' · ') || 'off';
  const exp = el('button', { className: 'expp', ariaLabel: `Expression pedal: ${expText}. Open settings`, title: 'Expression pedal settings' },
    el('div', { className: 'treadle' }),
    el('div', { className: 'base' }, el('span', { className: `led${active ? ' on' : ''}` }), el('b', { textContent: 'EXP' }), el('small', { textContent: expText })));
  exp.onclick = () => onExp?.();
  // NS GATE..REVERB sit where a real rig has its effects loop: after the amp.
  const loopStart = MODULES.indexOf('NS GATE');
  const loop = css(el('div', { className: 'loop', title: 'These effects come after amp and cab, like in an effects loop' }, el('span', { textContent: 'EFFECTS LOOP · after the amp' })),
    `left:${left(loopStart) - 12}px;width:${left(9) - G - left(loopStart) + 24}px;height:${PH + 30}px`);
  const row = css(el('div', { className: 'row' }, loop, svg,
    port('IN', 'input', 'INPUT', 'Input level of the pedal (applies to all presets)'), ...boxes,
    usbOut(), exp), `width:${rowW}px;height:${rowH}px;gap:${G}px`);
  const on = state.modules.filter((w) => w[0]).length;
  root.replaceChildren(amp, el('section', { className: 'board', ariaLabel: 'Pedalboard' }, row),
    el('p', { className: 'hint', textContent: `Drag a knob sideways · click the name for the whole pedal · footswitch = on/off · ${on} of 9 active` }));
}

// One pedal, large, for the popup: every parameter as a knob, type choice, footswitch.
export function renderPedal(root, { state, defs, i, onChange }) {
  const w = state.modules[i], t = typeOf(state, defs, i), types = defs[MODULES[i]];
  const { bg, ink, edge, knob: kLook, brand } = paint(state, defs, i);
  const origin = i === AMP ? AMPS[w[1]]?.[1] : '';
  const type = el('select', { ariaLabel: 'Type' }, ...types.map((x, k) => el('option', { value: k,
    textContent: `${k + 1}. ${x.name}${i === AMP && AMPS[k] ? ' — ' + AMPS[k][1] : ''}` })));
  type.value = w[1];
  type.onchange = () => { setType(state, defs, i, +type.value); onChange(true); };
  const foot = el('button', { className: 'foot', ariaLabel: w[0] ? 'Bypass' : 'Switch on', ariaPressed: String(!!w[0]) });
  foot.onclick = () => { w[0] = w[0] ? 0 : 1; onChange(true); };
  const box = css(el('div', { className: `big${w[0] ? '' : ' off'}` },
    css(el('div', { className: 'head' },
      ...(brand ? [el('div', { className: 'br', textContent: brand })] : []),
      el('div', { className: 'nm', textContent: t.name }),
      el('div', { className: 'or', textContent: origin ? modelOf(origin, brand) : MODULES[i] })), `color:${ink}`),
    css(el('div', { className: 'knobs' }, ...t.params.map((p) => knob(p, w, 2 + p.slot, 68, kLook, (done) => onChange(false, done)))), `color:${ink}`),
    el('div', { className: 'bottom' }, el('span', { className: `led${w[0] ? ' on' : ''}` }), foot)),
  `background:${SHEEN}, ${bg};box-shadow:0 10px 0 rgba(0,0,0,.45), 0 20px 40px rgba(0,0,0,.5)${edge ? `, inset 0 0 0 8px ${edge}` : ''}`);
  root.replaceChildren(el('label', { className: 'type' }, 'Type ', type), box);
}
