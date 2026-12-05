// DNAfx GiT Core (Mooer OEM "HB80") USB-HID protocol.
// Reverse-engineered from the official macOS app "DNAfx GiT Core V1.0.0".
// Frame: AA 55 | len (LE, = 1 + data bytes) | cmd | data | CRC16 (big-endian)
// CRC: CCITT poly 0x1021, init 0, over len+cmd+data, result inverted.

export const VID = 0x0483;
export const PID = 0x5703;

// Module order = page order on the device (page = 6 + index, cmd = 0x82 + index).
export const MODULES = ['FX/COMP', 'DS/OD', 'AMP', 'CAB', 'NS GATE', 'EQ', 'MOD', 'DELAY', 'REVERB'];
// 16-bit words per module: [SWITCH, TYPE, slot0..]. From the app's moduleDataLength table.
export const MODULE_WORDS = [6, 5, 8, 7, 5, 11, 9, 9, 6];

export const CMD = {
  CONNECT: 0x00,
  SELECT_PRESET: 0x96,   // data: [preset 1..200]
  SAVE_CURRENT: 0x97,    // data: [slot, name(14 bytes)]
  SAVE_OTHER: 0xa3,      // data: [slot, name(14 bytes)]
  FUNCTION: 0x98,        // data: 3 words MODULE_CTRL, PARA_CTRL, FUN_SWITCH
  EXP_VOL: 0xb3,         // data: 3 words VOL_SWITCH, VOL_MIN, VOL_MAX
  PAGE: 0xb4,            // data: [page, 0]; page 5 = preset screen
  READ_CURRENT: 0xb0,    // data: [0]; pedal answers with REPLY.DUMP
  NAMES: 0xc1,           // data: [0]; pedal answers IR names (0x41), then we send READ_ALL
  READ_ALL: 0xa0,        // data: [0]; pedal streams every preset as REPLY.PRESET_DATA
  READ_PRESET: 0xa1,     // data: [preset]; pedal answers REPLY.PRESET_DATA_ONE
  WRITE_PRESET: 0xc3,    // data: preset record (159 bytes); pedal answers REPLY.WRITE_OK
  MODULE_BASE: 0x82,     // + module index; data: words LE
  INPUT_LEVEL: 0xa4,     // data: [level 0..21, 0]  global, system menu "INPUT LEVEL"
  OTG_LEVEL: 0xa7,       // data: [level 0..21, 0]  global, system menu "OTG OUTPUT"
};
// Replies mirror requests with bit 7 cleared (0x96 -> 0x16, 0xB0 -> 0x30, 0xA4 -> 0x24).

// Frames the pedal sends (cmd byte of incoming frames).
export const REPLY = {
  INFO: 0x01,            // answer to CONNECT: device name + versions
  MODULE_FIRST: 0x02,    // 0x02..0x0A: module (cmd - 2) changed on the pedal
  PRESET: 0x16,          // data[0] = preset selected on the pedal
  DUMP: 0x30,            // current preset, see parsePresetDump
  EXP: 0x33,             // 3 words VOL_SWITCH, VOL_MIN, VOL_MAX
  INPUT_LEVEL: 0x24,
  OTG_LEVEL: 0x27,
  PRESET_DATA: 0x20,     // preset record, see parsePresetRecord
  PRESET_DATA_ONE: 0x21, // same, answer to READ_PRESET
  IR_NAMES: 0x41,
  WRITE_OK: 0x43,
};

const TABLE = new Uint16Array(256).map((_, i) => {
  let c = i << 8;
  for (let k = 0; k < 8; k++) c = c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1;
  return c & 0xffff;
});

export function crc16(bytes) {
  let c = 0;
  for (const b of bytes) c = ((c << 8) ^ TABLE[((c >> 8) ^ b) & 0xff]) & 0xffff;
  return ~c & 0xffff;
}

export function frame(cmd, data = []) {
  const len = data.length + 1;
  const body = [len & 0xff, len >> 8, cmd, ...data];
  const crc = crc16(body);
  return Uint8Array.from([0xaa, 0x55, ...body, crc >> 8, crc & 0xff]);
}

export const words = (arr) => arr.flatMap((w) => [w & 0xff, (w >> 8) & 0xff]);

export function readWords(bytes, offset, count) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(bytes[offset + 2 * i] | (bytes[offset + 2 * i + 1] << 8));
  return out;
}

// Split a frame into 64-byte output reports: [chunkLen, ...chunk(<=63)] zero-padded.
export function toReports(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i += 63) {
    const chunk = bytes.subarray(i, i + 63);
    const r = new Uint8Array(64);
    r[0] = chunk.length;
    r.set(chunk, 1);
    out.push(r);
  }
  return out;
}

// Stream parser: feed input-report payloads, get back complete frames {cmd, data}.
export class Parser {
  buf = [];
  badCrc = 0;
  push(bytes) {
    this.buf.push(...bytes);
    const frames = [];
    for (;;) {
      const s = this.buf.findIndex((b, i) => b === 0xaa && this.buf[i + 1] === 0x55);
      if (s < 0) { this.buf = this.buf.at(-1) === 0xaa ? [0xaa] : []; break; }
      if (s > 0) this.buf.splice(0, s);
      if (this.buf.length < 4) break;
      const len = this.buf[2] | (this.buf[3] << 8);
      if (this.buf.length < len + 6) break;
      const f = this.buf.splice(0, len + 6);
      const crc = (f[len + 4] << 8) | f[len + 5];
      if (crc16(f.slice(2, len + 4)) !== crc) { this.badCrc++; continue; }
      frames.push({ cmd: f[4], data: f.slice(5, len + 4) });
    }
    return frames;
  }
}

// Offsets inside the "current preset" reply (frame data, i.e. after cmd byte):
// data[0]=preset nr, data[1]=page, data[2..134)=9 modules, then 6 words func+exp.
export function parsePresetDump(data) {
  if (data.length < 146) return null;
  return { preset: data[0], page: data[1], ...readSound(data, 2) };
}

const EXP_KEYS = ['MODULE_CTRL', 'PARA_CTRL', 'FUN_SWITCH', 'VOL_SWITCH', 'VOL_MIN', 'VOL_MAX'];

// 9 modules (132 bytes) followed by 6 exp/function words (12 bytes).
function readSound(data, off) {
  const modules = MODULE_WORDS.map((n) => { const w = readWords(data, off, n); off += n * 2; return w; });
  const vals = readWords(data, off, 6);
  return { modules, exp: Object.fromEntries(EXP_KEYS.map((k, i) => [k, vals[i]])) };
}

// Stored preset record (159 bytes), used by READ_ALL / READ_PRESET / WRITE_PRESET:
// [preset nr, name (14 bytes), 9 modules, 6 exp/function words].
export const RECORD_LEN = 159;

export function parsePresetRecord(data) {
  if (data.length < RECORD_LEN) return null;
  const name = String.fromCharCode(...data.slice(1, 15)).replace(/[\0\xff]+.*$/s, '').trim();
  return { preset: data[0], name, ...readSound(data, 15) };
}

export function buildPresetRecord(preset, { name, modules, exp }) {
  return [preset, ...nameBytes(name), ...words(modules.flat()), ...words(EXP_KEYS.map((k) => exp[k]))];
}

export function nameBytes(name) {
  const b = new Uint8Array(14);
  b.set(new TextEncoder().encode(name.replace(/[^\x20-\x7e]/g, '')).subarray(0, 14));
  return [...b];
}
