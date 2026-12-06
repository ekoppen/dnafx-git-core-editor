// Run: node tests/protocol.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc16, frame, Parser, toReports, parsePresetDump, words, MODULE_WORDS } from '../web/protocol.js';
import { buildDefs, phbToState, stateToPhb } from '../web/model.js';

const enc = (s) => [...new TextEncoder().encode(s)];

// CRC = CRC-16/XMODEM inverted (XMODEM("123456789") = 0x31C3).
assert.equal(crc16(enc('123456789')), ~0x31c3 & 0xffff);

// Select preset 3: AA 55 02 00 96 03 + crc
const f = frame(0x96, [3]);
assert.deepEqual([...f.slice(0, 6)], [0xaa, 0x55, 0x02, 0x00, 0x96, 0x03]);
assert.equal(f.length, 8);

// Parser: survives garbage, split delivery, and rejects bad CRC.
const p = new Parser();
assert.deepEqual(p.push([1, 2, ...f.slice(0, 3)]), []);
assert.deepEqual(p.push(f.slice(3)), [{ cmd: 0x96, data: [3] }]);
const bad = [...f]; bad[5] ^= 1;
assert.deepEqual(p.push(bad), []);
assert.equal(p.badCrc, 1);

// Reports: 64 bytes, first byte = chunk length.
const big = frame(0xc3, new Array(159).fill(7));
const reps = toReports(big);
assert.equal(reps.length, 3);
assert.ok(reps.every((r) => r.length === 64));
assert.deepEqual(reps.map((r) => r[0]), [63, 63, big.length - 126]);

// Preset dump layout.
const mods = MODULE_WORDS.map((n, i) => Array.from({ length: n }, (_, k) => i * 10 + k));
const dump = [7, 5, ...words(mods.flat()), ...words([1, 10, 0, 1, 0, 100])];
const d = parsePresetDump(dump);
assert.equal(d.preset, 7);
assert.deepEqual(d.modules, mods);
assert.deepEqual(d.exp, { MODULE_CTRL: 1, PARA_CTRL: 10, FUN_SWITCH: 0, VOL_SWITCH: 1, VOL_MIN: 0, VOL_MAX: 100 });

// .phb round trip with the user's real preset file.
const defs = buildDefs(JSON.parse(readFileSync(new URL('../web/types.json', import.meta.url))));
const phb = JSON.parse(readFileSync(new URL('./JEM 800 OD.phb', import.meta.url)));
const s = phbToState(phb, defs);
assert.equal(s.name, 'JEM 800 OD');
assert.deepEqual(s.modules[2].slice(0, 2), [1, 6]);           // AMP on, J800
assert.equal(s.modules[7][2 + 2], 1040);                       // DELAY TIME A: file 1000 + 40
assert.deepEqual(stateToPhb(s, defs).effectModule, phb.effectModule);
assert.deepEqual(stateToPhb(s, defs).Exp, phb.Exp);

console.log('ok');

// Real 0x30 dump captured from the pedal (2026-12-04), data after the cmd byte.
const real = '06 05 01 00 07 00 17 00 14 00 26 00 4e 00 01 00 00 00 2c 00 23 00 35 00 01 00 06 00 39 00 2c 00 3d 00 2f 00 2c 00 60 00 01 00 05 00 01 00 00 00 0a 00 1e 00 32 00 01 00 00 00 15 00 14 00 14 00 00 00 00 00 10 00 10 00 10 00 10 00 10 00 10 00 64 00 58 02 e2 04 00 00 00 00 32 00 32 00 32 00 32 00 32 00 32 00 32 00 01 00 00 00 0f 00 14 00 58 02 01 00 3f 03 01 00 00 00 01 00 01 00 06 00 1f 00 12 00 1e 00 00 00 01 00 00 00 00 00 00 00 64 00'
  .split(' ').map((h) => parseInt(h, 16));
const rd = parsePresetDump(real);
assert.deepEqual(rd.modules[0], [1, 7, 23, 20, 38, 78]);        // FX/COMP on, BLUE COMP
assert.deepEqual(rd.modules[2].slice(0, 2), [1, 6]);            // AMP on, J800
assert.equal(rd.modules[7][4], 600);                             // DELAY TIME 600 ms
assert.deepEqual(rd.exp, { MODULE_CTRL: 0, PARA_CTRL: 1, FUN_SWITCH: 0, VOL_SWITCH: 0, VOL_MIN: 0, VOL_MAX: 100 });
console.log('real dump ok');

// Preset record (backup/restore) round trip, using the real dump's sound.
import { buildPresetRecord, parsePresetRecord, RECORD_LEN } from '../web/protocol.js';
const rec = buildPresetRecord(42, { name: 'MY TONE', modules: rd.modules, exp: rd.exp });
assert.equal(rec.length, RECORD_LEN);
assert.deepEqual(parsePresetRecord(rec), { preset: 42, name: 'MY TONE', modules: rd.modules, exp: rd.exp });
const padded = [...rec]; padded.fill(0xff, 1 + 7, 15);           // pedal may pad names with 0xFF
assert.equal(parsePresetRecord(padded).name, 'MY TONE');
console.log('record ok');

// Sound assistant: model answer -> state, clamped; catalogue lists every module.
import { toState, catalog, library } from '../web/ai.js';
import { emptyState } from '../web/model.js';
const cat = catalog(defs);
assert.ok(cat.includes('## REVERB') && cat.includes('J800'));
const ai = toState({ name: 'srv blues tone extra', modules: [
  { module: 'AMP', on: true, type: 6, params: [{ name: 'gain', value: 35 }, { name: 'MST', value: 999 }] },
  { module: 'DELAY', on: true, type: 1, params: [{ name: 'TIME', value: 120 }] },
  { module: 'EQ', on: true, type: 0, params: [{ name: '100Hz', value: -3 }] },
  { module: 'NOPE', on: true, type: 0, params: [] },
] }, defs, emptyState());
assert.equal(ai.name, 'SRV BLUES TONE');
assert.deepEqual(ai.modules[2].slice(0, 3), [1, 6, 35]);         // AMP on, J800, GAIN 35
assert.equal(ai.modules[2][7], 100);                               // MST clamped to max
const eq = defs.EQ[0].params.find((p) => p.name === '100Hz');
assert.equal(ai.modules[5][2 + eq.slot], 16 - 3);                 // -3 dB stored offset from 16
const time = defs.DELAY[1].params.find((p) => p.name === 'TIME');
assert.equal(ai.modules[7][2 + time.slot], 120);                   // ms stored as is
const lib = library(new Map([[1, { ...ai, preset: 1, name: 'FAB' }], [160, { ...ai, preset: 160, name: 'EMPTY' }], [161, { ...ai, preset: 161, name: 'MINE' }]]), defs);
assert.match(lib.factory, /^P001 FAB: .*DELAY/);                    // factory line lists active modules
assert.ok(!lib.user.includes('EMPTY') && lib.user.startsWith('P161 MINE'));
console.log('ai ok');

// Tone analysis: a 1 kHz tone peaks in the 1 kHz band; silence is skipped; a brighter signal shows "more treble".
import { N, BANDS, Spectrum, compare, describe } from '../web/spectrum.js';
const tone = (hz, amp = 0.5, rate = 48000) => Float32Array.from({ length: N }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));
const s1 = new Spectrum(48000);
assert.equal(s1.add(new Float32Array(N)), false);
s1.add(tone(1000));
const b1 = s1.bands();
assert.equal(BANDS[b1.indexOf(Math.max(...b1))].toFixed(0), '1008');   // band centre nearest 1 kHz
assert.ok(Math.abs(s1.crestDb - 3) < 0.2);                              // sine: peak/RMS = 3 dB
const mix = (...xs) => xs[0].map((_, i) => xs.reduce((a, x) => a + x[i], 0));
const dull = new Spectrum(48000), bright = new Spectrum(48000);
dull.add(mix(tone(150, 0.3), tone(1000, 0.3)));
bright.add(mix(tone(150, 0.3), tone(1000, 0.3), tone(7000, 0.3)));
const treble = compare(bright, dull).find((d) => d.name.startsWith('treble'));
assert.ok(treble.db > 20);
assert.match(describe(bright, dull), /more treble/);
console.log('spectrum ok');

// Tuner: low E sine, a 110 Hz sawtooth (rich in harmonics) is not mistaken for 220, drop D maps to the D string.
import { detectPitch, target, noteName } from '../web/tuner.js';
const wave = (hz, fn, len = 4096, rate = 48000) => Float32Array.from({ length: len }, (_, i) => 0.4 * fn(((hz * i) / rate) % 1));
const e2 = detectPitch(wave(82.41, (p) => Math.sin(2 * Math.PI * p)), 48000);
assert.ok(Math.abs(e2 - 82.41) < 0.3, `E2 ${e2}`);
const saw = detectPitch(wave(110, (p) => 2 * p - 1), 48000);
assert.ok(Math.abs(saw - 110) < 0.5, `saw ${saw}`);
assert.equal(detectPitch(new Float32Array(4096), 48000), null);
assert.equal(noteName(40), 'E2');
const dropD = target(73.42 * 2 ** (10 / 1200), 'Drop D');                    // D2, 10 cents sharp
assert.equal(dropD.name, 'D2'); assert.equal(dropD.string, 0); assert.ok(Math.abs(dropD.cents - 10) < 0.5);
assert.equal(target(440, 'Chromatic').name, 'A4');
console.log('tuner ok');
import { describeExample } from '../web/spectrum.js';
assert.match(describeExample(bright, 'Little Wing.mp3'), /^Make a sound like this example \(Little Wing\.mp3\)\. .*treble \(5-10 kHz\) \+\d+ dB/);
console.log('example ok');
