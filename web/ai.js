// Sound assistant: a description ("warm blues crunch", "The Edge") becomes a preset, made by Claude.
// The browser calls the Anthropic API directly with the user's own key, kept in localStorage
// (on the Wi-Fi bridge it can be fetched once from the board, behind the board password: bridge/aikey.ino).
import { MODULES } from './protocol.js';
import { rawRange, display } from './model.js';

const KEY = 'dnafx-anthropic-key';
const MODEL = 'claude-opus-5-5';
const API = 'https://api.anthropic.com/v1/messages';

// Everything the pedal offers, in display units, so the model can pick types and settings.
export function catalog(defs, basedOn = () => '') {
  return MODULES.map((m) => `## ${m}\n` + defs[m].map((t, k) => {
    const origin = basedOn(m, k);
    const params = t.params.map((p) => (p.items
      ? `${p.name} [choice: ${p.items.map((x, i) => `${i}=${x}`).join(', ')}]`
      : `${p.name} [${p.min}..${p.max}${p.unit ? ' ' + p.unit : ''}${p.perUnit !== 1 ? `, step ${p.perUnit}` : ''}]`));
    return `${k}: ${t.name}${origin ? ` (modelled on ${origin})` : ''} — ${params.join('; ')}`;
  }).join('\n')).join('\n\n');
}

// The current sound in display units, so a request like "more gain" can change it.
export function describe(state, defs) {
  return MODULES.map((m, i) => {
    const w = state.modules[i], t = defs[m][w[1]] ?? defs[m][0];
    return `${m}: ${w[0] ? 'on' : 'off'}, type ${w[1]} ${t.name}; `
      + t.params.map((p) => `${p.name}=${p.items ? w[2 + p.slot] : display(p, w[2 + p.slot]).replace(/ .*/, '')}`).join(', ');
  }).join('\n');
}

// One stored preset in one line, active modules only: the factory presets serve as examples.
export function brief(p, defs) {
  const on = MODULES.map((m, i) => {
    const w = p.modules[i];
    if (!w?.[0]) return '';
    const t = defs[m][w[1]] ?? defs[m][0];
    return `${m} ${t.name} (` + t.params.map((x) => `${x.name}=${x.items ? x.items[w[2 + x.slot]] : display(x, w[2 + x.slot]).replace(/ .*/, '')}`).join(', ') + ')';
  }).filter(Boolean);
  return `P${String(p.preset).padStart(3, '0')} ${p.name || '?'}: ${on.join('; ') || 'all off'}`;
}

// presets: Map nr -> record. Factory presets (P001-P150) and the user's own, empty slots left out.
export function library(presets, defs) {
  const list = [...presets.values()].sort((a, b) => a.preset - b.preset);
  const line = (p) => brief(p, defs);
  return {
    factory: list.filter((p) => p.preset <= 150).map(line).join('\n'),
    user: list.filter((p) => p.preset > 150 && p.name && p.name !== 'EMPTY').map(line).join('\n'),
  };
}

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['change', 'name', 'explanation', 'modules'],
  properties: {
    change: { type: 'boolean', description: 'true = suggest a (changed) sound; false = only answer, the sound stays as it is' },
    name: { type: 'string', description: 'Preset name, upper case, at most 14 ASCII characters' },
    explanation: { type: 'string', description: "In the user's language. With a sound: two to four sentences about the choices. With only an answer: the answer" },
    modules: {
      type: 'array', description: 'Exactly 9 modules, in catalogue order',
      items: {
        type: 'object', additionalProperties: false, required: ['module', 'on', 'type', 'params'],
        properties: {
          module: { type: 'string', enum: MODULES },
          on: { type: 'boolean' },
          type: { type: 'integer', description: 'Type number from the catalogue' },
          params: {
            type: 'array',
            items: {
              type: 'object', additionalProperties: false, required: ['name', 'value'],
              properties: { name: { type: 'string' }, value: { type: 'number', description: 'In the catalogue unit; for a choice, its number' } },
            },
          },
        },
      },
    },
  },
};

const SYSTEM = (cat) => `You are an experienced guitar tech who builds sounds for the Harley Benton DNAfx GiT Core multi-effect.
The signal runs in this order: FX/COMP, DS/OD, AMP, CAB, NS GATE, EQ, MOD, DELAY, REVERB.
Only use types and knobs from the catalogue below, with values inside their range. Give every knob of the chosen type a value.
Switch off modules the sound does not need. Pick a cabinet that suits the amp. AMP MST is the preset volume: keep it around 50-70.
If the user asks to change the current sound ("more gain", "lose the delay"), change only what is needed and leave the rest as it is.
If the user names an artist, song or album, approach that well-known sound with what the pedal has.
This can be a conversation: earlier questions and your suggestions are above. If the user refers to them ("like the first one", "back to the previous one but with more reverb"), use that suggestion as the starting point.
Every message contains the sound currently on the pedal; the user may have turned knobs themselves.
If the user asks something that does not call for a different sound ("what does PRES do?", "why does this sound thin?", "which factory preset is close to Slash?"), set change to false, put the answer in explanation and leave modules empty.
Below are also this pedal's factory presets and the user's own presets. Use them as examples of what sounds good on this pedal, and when the user refers to them ("like P012", "my NOFX PUNK").
Always write explanation in the language the user writes in.

# Catalogue
${cat}`;

// Model answer -> editor state. Every value is clamped; unknown modules, types and names are ignored.
export function toState(answer, defs, base) {
  const s = { name: String(answer.name ?? 'AI TONE').toUpperCase().slice(0, 14), modules: structuredClone(base.modules), exp: { ...base.exp } };
  for (const a of answer.modules ?? []) {
    const i = MODULES.indexOf(a.module);
    if (i < 0) continue;
    const types = defs[a.module], w = s.modules[i];
    if (Number.isInteger(a.type) && types[a.type]) w[1] = a.type;
    w[0] = a.on ? 1 : 0;
    const given = new Map((a.params ?? []).map((p) => [String(p.name).toUpperCase(), Number(p.value)]));
    for (const p of types[w[1]].params) {
      const [lo, hi] = rawRange(p);
      const v = given.get(p.name.toUpperCase());
      const raw = Number.isFinite(v) ? (p.items ? Math.round(v) : Math.round(v / p.perUnit) + p.offset) : w[2 + p.slot];
      w[2 + p.slot] = Math.min(hi, Math.max(lo, raw));
    }
  }
  return s;
}

export const getKey = () => localStorage.getItem(KEY) ?? '';
export const setKey = (k) => (k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY));

// One turn of the conversation. history = earlier turns ([user, assistant, ...]), never edited:
// the API needs the earlier turns (and their thinking blocks) back unchanged.
// Returns the parsed answer and the two messages to append to the history.
// lib = library(...) or null when the presets have not been read yet.
export async function askClaude(request, state, defs, basedOn, history = [], note = '', lib = null) {
  const key = getKey();
  const user = { role: 'user', content: `${note ? note + '\n\n' : ''}Current sound:\n${describe(state, defs)}\n\nRequest: ${request}` };
  if (!key) throw new Error('no API key set yet (Key button)');
  const res = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 16000,
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      // Stable blocks first and cached; the user's own presets change, so they come last.
      system: [
        { type: 'text', text: SYSTEM(catalog(defs, basedOn)), cache_control: { type: 'ephemeral' } },
        ...(lib?.factory ? [{ type: 'text', text: `# Factory presets\n${lib.factory}`, cache_control: { type: 'ephemeral' } }] : []),
        ...(lib?.user ? [{ type: 'text', text: `# The user's own presets\n${lib.user}` }] : []),
      ],
      messages: [...history, user],
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
  if (body.stop_reason === 'refusal') throw new Error('Claude declined this request');
  if (body.stop_reason === 'max_tokens') throw new Error('the answer was too long and was cut off');
  const text = body.content?.find((c) => c.type === 'text')?.text;
  if (!text) throw new Error('empty answer');
  return { answer: JSON.parse(text), turn: [user, { role: 'assistant', content: body.content }] };
}

// Quick refinements under the chat; a click sends them as a message.
const CHIPS = ['more gain', 'less gain', 'warmer', 'brighter', 'more reverb', 'less reverb', 'add delay', 'no delay', 'cleaner', 'louder'];
const HELLO = 'Describe a sound or name an example ("warm blues like SRV", "The Edge"). '
  + 'Then fine-tune it: "more reverb", "like the first one but with delay". Every suggestion goes straight to the pedal. '
  + 'You can write in any language.';

// The chat panel (#chat) on the right: conversation, quick refinements, one button per suggestion.
export function initAssistant({ defs, basedOn, status, getState, setState, getLibrary = () => null }) {
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  let chat = [];          // API conversation so far, append-only
  let note = '';          // told to Claude with the next question (undo / picked an earlier suggestion)
  let busy = false;
  const suggestions = []; // [{name, sound, before, node}]

  const log = $('chatLog');
  const add = (node) => { log.append(node); log.scrollTop = log.scrollHeight; return node; };
  const hello = () => log.replaceChildren(el('div', { className: 'msg hello', textContent: HELLO }));
  const mark = (s) => suggestions.forEach((x) => x.node.classList.toggle('current', x === s));

  function use(s, sound, why) {
    setState(structuredClone(sound));
    mark(s);
    note = why;
  }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    busy = true; $('aiGo').disabled = true;
    add(el('div', { className: 'msg user', textContent: text }));
    const wait = add(el('div', { className: 'msg wait', textContent: 'Claude is thinking…' }));
    try {
      const before = getState();
      const { answer, turn } = await askClaude(text, before, defs, basedOn, chat, note, getLibrary());
      chat.push(...turn); note = '';
      if (answer.change === false) {   // just an answer, the sound stays
        wait.replaceWith(el('div', { className: 'msg bot', textContent: answer.explanation ?? '' }));
        status('answer from Claude', 'ok');
        return;
      }
      const sound = toState(answer, defs, before);
      const s = { name: sound.name, sound: structuredClone(sound), before: structuredClone(before) };
      const n = suggestions.length + 1;
      const again = el('button', { textContent: 'Use this', title: 'Put this sound back on the pedal' });
      again.onclick = () => use(s, s.sound, `(The user picked suggestion ${n} again, "${s.name}".)`);
      const back = el('button', { textContent: 'Undo', title: 'Go back to the sound before this suggestion' });
      back.onclick = () => { use(null, s.before, `(The user undid suggestion ${n}.)`); };
      s.node = el('div', { className: 'msg bot' }, el('b', { textContent: `${n}. ${sound.name}` }),
        answer.explanation ?? '', el('div', { className: 'acts' }, again, back));
      wait.replaceWith(s.node);
      suggestions.push(s);
      setState(sound);
      mark(s);
      status(`sound "${sound.name}" created`, 'ok');
    } catch (e) {
      wait.replaceWith(el('div', { className: 'msg err', textContent: `Failed: ${e.message}` }));
      status(`creating the sound failed: ${e.message}`, 'err');
    } finally {
      log.scrollTop = log.scrollHeight;
      busy = false; $('aiGo').disabled = false;
    }
  }

  $('chatForm').onsubmit = (e) => { e.preventDefault(); const t = $('aiText').value; $('aiText').value = ''; send(t); };
  $('aiText').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('chatForm').requestSubmit(); } };
  $('chips').replaceChildren(...CHIPS.map((c) => { const b = el('button', { type: 'button', textContent: c }); b.onclick = () => send(c); return b; }));
  $('aiNew').onclick = () => { chat = []; note = ''; suggestions.length = 0; hello(); status('new conversation'); };
  const showKey = () => { $('aiKey').textContent = getKey() ? 'Key ✓' : 'Key'; };
  // Editor served by the bridge, no key yet: fetch it from the board (the browser asks for the board password).
  const fromBoard = async () => {
    if (location.protocol !== 'http:' || getKey()) return false;
    try {
      const r = await fetch('/aikey', { cache: 'no-store' });
      if (!r.ok) return false;   // no board password, no key stored, wrong password or cancelled
      setKey((await r.text()).trim());
      status('API key fetched from the bridge', 'ok');
      return true;
    } catch { return false; }
  };
  $('aiKey').onclick = async () => {
    if (await fromBoard()) return showKey();
    const k = prompt('Anthropic API key (stored in this browser; empty = remove):', '');
    if (k !== null) { setKey(k.trim()); showKey(); }
  };
  $('chatToggle').onclick = () => localStorage.setItem('nochat', document.body.classList.toggle('nochat') ? '1' : '');
  document.body.classList.toggle('nochat', !!localStorage.getItem('nochat'));
  showKey();
  hello();
}
