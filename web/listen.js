// Tuner panel: input level meter (also in the header) and tuner, on the pedal's USB audio or another input.
import { TUNINGS, detectPitch, target, noteName } from './tuner.js';

const $ = (id) => document.getElementById(id);
const N = 4096, FLOOR_DB = -60;   // samples per read (~85 ms: room for the lowest strings); meter floor
const PEDAL_NAME = /dnafx|git core|mooer|harley/i;
let ctx, stream, analyser, raf = 0, clipUntil = 0;
const buf = new Float32Array(N);
const toDb = (x) => 20 * Math.log10(Math.max(x, 1e-9));
const peakOf = (xs) => xs.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const TUNE_MS = 60, IN_TUNE = 5;   // cents
let nextTune = 0, lastPitch = 0, recent = [];
let lastLoud = 0, silentHint = false;
let hooks = null, cleanSaved = null;   // hooks from app.js; module on/off states while effects are off for tuning

async function listDevices() {
  const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  const sel = $('lIn'), keep = sel.value;
  sel.replaceChildren(...inputs.map((d, i) => new Option(d.label || `Input ${i + 1}`, d.deviceId)));
  const pedal = inputs.find((d) => PEDAL_NAME.test(d.label));
  sel.value = inputs.some((d) => d.deviceId === keep) ? keep : pedal?.deviceId ?? stream?.getAudioTracks()[0]?.getSettings().deviceId ?? '';
}

async function start() {
  stop();
  const id = $('lIn').value;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: {
      deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) { $('lMsg').textContent = `No access to the input: ${e.message}`; return; }
  ctx ??= new AudioContext();
  await ctx.resume();
  analyser = ctx.createAnalyser();
  analyser.fftSize = N;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const current = stream.getAudioTracks()[0].getSettings().deviceId;
  await listDevices();                 // labels are only known after permission
  const pedal = [...$('lIn').options].find((o) => PEDAL_NAME.test(o.text));
  if (!id && pedal && pedal.value !== current) { $('lIn').value = pedal.value; return start(); }   // prefer the pedal
  $('lMsg').textContent = '';
  lastLoud = performance.now(); silentHint = false;
  $('lStart').textContent = 'Stop';
  $('hvu').hidden = false;
  updateClean();
  tick();
}

function stop() {
  cancelAnimationFrame(raf);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null; analyser = null;
  $('lStart').textContent = 'Start';
  $('hvu').hidden = true;
  showLevel(FLOOR_DB, false);
  showTune(null);
}

function showLevel(db, clip) {
  const pct = Math.max(0, Math.min(100, ((db - FLOOR_DB) / -FLOOR_DB) * 100));
  for (const vu of document.querySelectorAll('.vu')) {
    vu.querySelector('i').style.width = `${100 - pct}%`;
    vu.classList.toggle('clip', clip);
  }
  $('lDb').textContent = db <= FLOOR_DB ? '–∞ dB' : `${db.toFixed(0)} dB`;
}

let shown = FLOOR_DB;
function tick() {
  analyser.getFloatTimeDomainData(buf);
  const peak = peakOf(buf.subarray(N - 2048));           // the last ~40 ms, so the meter reacts quickly
  if (peak >= 0.99) clipUntil = performance.now() + 1500;
  if (peak > 0.003) lastLoud = performance.now();
  else if (performance.now() - lastLoud > 3000 && !silentHint) {
    silentHint = true;
    const fromPedal = PEDAL_NAME.test($('lIn').selectedOptions[0]?.text ?? '');
    if (fromPedal) $('lMsg').textContent = hooks?.otgLevel?.() === 0
      ? 'No sound from the pedal: its USB audio level is 0. Close this panel and turn up LEVEL on USB AUDIO at the end of the board.'
      : 'No sound from the pedal yet. Play something, and check LEVEL on USB AUDIO at the end of the board (0 = silent).';
  }
  shown = Math.max(toDb(peak), shown - 1.2);                // fall back slowly, like a studio meter
  showLevel(shown, performance.now() < clipUntil);
  if (performance.now() >= nextTune) { nextTune = performance.now() + TUNE_MS; tune(buf); }
  raf = requestAnimationFrame(tick);
}

function tune(samples) {
  const hz = detectPitch(samples, ctx.sampleRate);
  if (hz) { recent = [...recent.slice(-2), hz]; lastPitch = performance.now(); }
  else if (performance.now() - lastPitch > 600) { recent = []; showTune(null); return; }
  if (!hz) return;
  const median = [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)];
  showTune(target(median, $('tTuning').value));
}

function showTune(t) {
  const lcd = $('otgLcd');   // the display on the board's USB AUDIO unit
  if (lcd) {
    lcd.dataset.live = stream ? '1' : '';
    lcd.textContent = t ? t.name.replace(/\d/, '') : stream ? '—' : lcd.classList.contains('mute') ? 'MUTE' : 'TUNE';
    lcd.classList.toggle('ok', !!t && Math.abs(t.cents) < IN_TUNE);
  }
  $('tNote').textContent = t ? t.name : '–';
  const ct = t ? Math.round(t.cents) || 0 : 0;
  $('tCents').textContent = t ? `${ct > 0 ? '+' : ''}${ct} ct` : '';
  $('tNeedle').style.left = `${50 + Math.max(-50, Math.min(50, t?.cents ?? 0))}%`;
  $('tNeedle').hidden = !t;
  $('tuner').classList.toggle('ok', !!t && Math.abs(t.cents) < IN_TUNE);
  [...$('tStrings').children].forEach((el, i) => el.classList.toggle('cur', t?.string === i));
}

function showStrings() {
  const strings = TUNINGS[$('tTuning').value] ?? [];
  $('tStrings').replaceChildren(...strings.map((m) => Object.assign(document.createElement('span'), { textContent: noteName(m).replace(/\d/, '') })));
  localStorage.setItem('dnafx-tuning', $('tTuning').value);
}

// Effects off while tuning: switch every module off, and back to how it was when the panel closes.
// The unsaved-changes bar is restored too, so tuning leaves no trace.
function clean(on) {
  if (!hooks?.connected()) return;
  const state = hooks.getState();
  if (on && !cleanSaved) {
    cleanSaved = { state, on: state.modules.map((m) => m[0]), unsaved: hooks.isUnsaved() };
    state.modules.forEach((m, i) => { if (m[0]) { m[0] = 0; hooks.sendModule(i); } });
  } else if (!on && cleanSaved) {
    if (cleanSaved.state === state) {   // still the same sound (not switched preset on the pedal meanwhile)
      state.modules.forEach((m, i) => { if (m[0] !== cleanSaved.on[i]) { m[0] = cleanSaved.on[i]; hooks.sendModule(i); } });
      hooks.setUnsaved(cleanSaved.unsaved);
    }
    cleanSaved = null;
  }
}
const updateClean = () => clean($('listen').open && !!stream && $('tClean').checked);

// Opens the panel; startNow also starts listening (from the board's tuner display).
export function openListen(startNow) {
  if (!navigator.mediaDevices?.getUserMedia) return;
  $('listen').showModal(); listDevices(); updateClean();
  if (startNow && !stream) start();
}

export function initListen(appHooks) {
  hooks = appHooks;
  if (!navigator.mediaDevices?.getUserMedia) { $('listenBtn').hidden = true; return; }
  $('listenBtn').onclick = $('hvu').onclick = () => openListen(false);
  $('lClose').onclick = () => $('listen').close();
  $('listen').addEventListener('close', updateClean);   // also on Escape
  $('tClean').checked = localStorage.getItem('dnafx-tune-clean') !== '0';
  $('tClean').onchange = () => { localStorage.setItem('dnafx-tune-clean', $('tClean').checked ? '1' : '0'); updateClean(); };
  $('lStart').onclick = () => { if (stream) { stop(); updateClean(); } else start(); };
  $('lIn').onchange = () => stream && start();
  $('tTuning').replaceChildren(...Object.keys(TUNINGS).map((t) => new Option(t, t)));
  $('tTuning').value = TUNINGS[localStorage.getItem('dnafx-tuning')] !== undefined ? localStorage.getItem('dnafx-tuning') : 'Standard E';
  $('tTuning').onchange = showStrings;
  showStrings();
}

