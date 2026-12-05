// Effect definitions + .phb (preset file) conversion.
// types.json, per module: [[typeName, [[param, slot, min, max, unit?, perUnit?, items?], ...]], ...]
// (slot = the param's position in the module's words after [on, type]).
import { MODULES, MODULE_WORDS } from './protocol.js';

export function buildDefs(json) {
  const defs = {};
  for (const m of MODULES) defs[m] = json[m].map(([name, params]) => ({ name, params: params.map(param) }));
  return defs;
}

function param([name, slot, min, max, unit = '', perUnit = 1, items = null]) {
  return {
    name, slot, min, max, items, unit, perUnit,
    // Device stores negative ranges shifted to start at 0 (EQ: 16 = 0 dB).
    offset: min < 0 ? -min : 0,
    // The official app subtracts 40 when writing params with min 40 (delay TIME) to .phb.
    fileOffset: min === 40 ? 40 : 0,
  };
}

export const rawRange = (p) => [p.min + p.offset, p.max + p.offset];

export function display(p, raw) {
  if (p.items) return p.items[raw] ?? `?${raw}`;
  const v = (raw - p.offset) * p.perUnit;
  return `${p.perUnit < 1 ? v.toFixed(1) : v}${p.unit ? ' ' + p.unit : ''}`;
}

export const emptyState = () => ({
  name: 'NEW PRESET',
  modules: MODULE_WORDS.map((n) => new Array(n).fill(0)),
  exp: { MODULE_CTRL: 0, PARA_CTRL: 0, FUN_SWITCH: 0, VOL_SWITCH: 0, VOL_MIN: 0, VOL_MAX: 100 },
});

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v | 0));

export function phbToState(phb, defs) {
  const s = emptyState();
  s.name = phb.fileInfo?.preset_name ?? s.name;
  MODULES.forEach((m, i) => {
    const src = phb.effectModule?.[m];
    if (!src) return;
    const types = defs[m];
    const type = clamp(src.TYPE, 0, types.length - 1);
    const w = s.modules[i];
    w[0] = src.SWITCH ? 1 : 0;
    w[1] = type;
    for (const p of types[type].params) {
      const v = src.Data?.[p.name];
      if (v == null || 2 + p.slot >= w.length) continue;
      const [lo, hi] = rawRange(p);
      w[2 + p.slot] = clamp(Number(v) + p.fileOffset, lo, hi);
    }
  });
  Object.keys(s.exp).forEach((k) => { if (phb.Exp?.[k] != null) s.exp[k] = Number(phb.Exp[k]); });
  return s;
}

export function stateToPhb(s, defs) {
  const effectModule = {};
  MODULES.forEach((m, i) => {
    const w = s.modules[i];
    const t = defs[m][w[1]] ?? defs[m][0];
    const Data = {};
    for (const p of t.params) Data[p.name] = w[2 + p.slot] - p.fileOffset;
    effectModule[m] = { TYPE: w[1], SWITCH: w[0], Data };
  });
  return {
    effectModule,
    Exp: { ...s.exp },
    fileInfo: { app: 'HB80 Edit', app_version: 'V1.0.0', device: 'HB80',
      preset_name: s.name, schema: 'HB80 Preset', device_version: 'V1.0.0' },
  };
}
