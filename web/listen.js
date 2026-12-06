// Listen panel: input level meter (also in the header) and tone match against an example sound.
import { N, BANDS, Spectrum, levels, toDb, compare, describe, describeExample } from './spectrum.js';
import { TUNINGS, detectPitch, target, noteName } from './tuner.js';

const $ = (id) => document.getElementById(id);
const CAPTURE_MS = 6000, FRAME_MS = 120, FLOOR_DB = -60;
const PEDAL_NAME = /dnafx|git core|mooer|harley/i;
let ctx, stream, analyser, raf = 0, clipUntil = 0, capture = null;
const buf = new Float32Array(N);
const sound = { example: null, mine: null };
const TUNE_MS = 60, IN_TUNE = 5;   // cents
let nextTune = 0, lastPitch = 0, recent = [];
let lastLoud = 0, silentHint = false, exampleName = '';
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
  setCaptureButtons();
  updateClean();
  tick();
}

function stop() {
  cancelAnimationFrame(raf);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null; analyser = null; capture = null;
  $('lStart').textContent = 'Start';
  $('hvu').hidden = true;
  showLevel(FLOOR_DB, false);
  showTune(null);
  setCaptureButtons();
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
  const { peak } = levels(buf.subarray(N - 2048));        // the last ~40 ms, so the meter reacts quickly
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
  if (performance.now() >= nextTune) { nextTune = performance.now() + TUNE_MS; tune(buf.subarray(N - 4096)); }
  if (capture && performance.now() >= capture.next) {
    capture.next += FRAME_MS;
    capture.spec.add(buf);
    const left = capture.end - performance.now();
    $(capture.kind === 'example' ? 'lExInfo' : 'lMineInfo').textContent = left > 0 ? `listening… ${Math.ceil(left / 1000)} s` : '';
    if (left <= 0) done(capture.kind, capture.spec, 'from the input');
  }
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

function startCapture(kind) {
  const now = performance.now();
  capture = { kind, spec: new Spectrum(ctx.sampleRate), next: now, end: now + CAPTURE_MS };
  if (kind === 'mine') clean(false);   // measure your real sound, effects included
}

function done(kind, spec, source) {
  if (kind === capture?.kind) capture = null;
  const info = $(kind === 'example' ? 'lExInfo' : 'lMineInfo');
  if (!spec.frames) { info.textContent = 'Nothing heard: play while it listens.'; updateClean(); return; }
  sound[kind] = spec;
  if (kind === 'example') exampleName = source.startsWith('from ') && source !== 'from the input' ? source.slice(5) : '';
  updateClean();
  info.textContent = `measured ${source}`;
  draw();
}

async function openExample(file) {
  $('lExInfo').textContent = 'analysing…';
  try {
    ctx ??= new AudioContext();
    const audio = await ctx.decodeAudioData(await file.arrayBuffer());
    done('example', Spectrum.fromBuffer(audio), `from ${file.name}`);
  } catch { $('lExInfo').textContent = 'Could not read this audio file.'; }
}

function draw() {
  const cv = $('lGraph'), g = cv.getContext('2d'), W = cv.width, H = cv.height, RANGE = 18;
  const x = (f) => (Math.log(f / BANDS[0]) / Math.log(BANDS.at(-1) / BANDS[0])) * (W - 40) + 30;
  const y = (db) => H / 2 - (db / RANGE) * (H / 2 - 10);
  g.clearRect(0, 0, W, H);
  g.font = '11px system-ui'; g.fillStyle = '#8a919c'; g.strokeStyle = '#2e333b';
  for (const [f, t] of [[100, '100'], [1000, '1k'], [10000, '10k']]) { g.beginPath(); g.moveTo(x(f), 0); g.lineTo(x(f), H); g.stroke(); g.fillText(t, x(f) + 3, H - 4); }
  for (const db of [-12, 0, 12]) { g.beginPath(); g.moveTo(30, y(db)); g.lineTo(W, y(db)); g.stroke(); g.fillText(`${db > 0 ? '+' : ''}${db}`, 2, y(db) + 4); }
  for (const [kind, color, width] of [['mine', '#f2a93b', 3], ['example', '#e6e6e6', 1.5]]) {   // example on top, thinner
    if (!sound[kind]) continue;
    g.strokeStyle = color; g.lineWidth = width; g.beginPath();
    sound[kind].bands().forEach((db, i) => g[i ? 'lineTo' : 'moveTo'](x(BANDS[i]), y(Math.max(-RANGE, Math.min(RANGE, db)))));
    g.stroke(); g.lineWidth = 1;
  }
  const both = sound.example && sound.mine;
  $('lAsk').disabled = !sound.example;
  $('lAsk').textContent = both ? 'Ask the assistant to match' : 'Ask the assistant for this sound';
  $('lDiff').textContent = both
    ? compare(sound.example, sound.mine).map((d) => { const r = Math.round(d.db) || 0; return `${d.name}: ${r > 0 ? '+' : ''}${r} dB`; }).join(' · ') + '  (example compared with yours)'
    : sound.example ? 'Ask the assistant for a sound like this (add the song or artist to the message if you know it), or measure your sound first to compare.'
    : sound.mine ? 'Next: measure an example (open an audio file, or listen to an input such as BlackHole).'
    : 'Measure an example and your own sound to compare them.';
  $('lDiff').classList.toggle('next', !both && !!(sound.example || sound.mine));
}

function setCaptureButtons() { $('lExCap').disabled = $('lMineCap').disabled = !stream; }

// Opens the panel; startNow also starts listening (from the board's tuner display).
export function openListen(startNow) {
  $('listen').showModal(); listDevices(); draw(); updateClean();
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
  $('lExFile').onclick = () => $('lExPick').click();
  $('lExPick').onchange = (e) => { if (e.target.files[0]) openExample(e.target.files[0]); e.target.value = ''; };
  $('lExCap').onclick = () => startCapture('example');
  $('lMineCap').onclick = async () => {   // your sound comes from the pedal: switch to it if it's listed
    const pedal = [...$('lIn').options].find((o) => PEDAL_NAME.test(o.text));
    if (pedal && $('lIn').value !== pedal.value) { $('lIn').value = pedal.value; await start(); }
    if (stream) startCapture('mine');
  };
  $('lAsk').onclick = () => {
    $('listen').close();
    document.body.classList.remove('nochat'); localStorage.setItem('nochat', '');
    $('aiText').value = sound.mine ? describe(sound.example, sound.mine) : describeExample(sound.example, exampleName);
    $('aiText').focus();
  };
  $('tTuning').replaceChildren(...Object.keys(TUNINGS).map((t) => new Option(t, t)));
  $('tTuning').value = TUNINGS[localStorage.getItem('dnafx-tuning')] !== undefined ? localStorage.getItem('dnafx-tuning') : 'Standard E';
  $('tTuning').onchange = showStrings;
  showStrings();
  setCaptureButtons();
}

