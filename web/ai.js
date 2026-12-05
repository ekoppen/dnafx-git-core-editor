// Sound assistant: a description ("warme blues crunch", "The Edge") becomes a preset, made by Claude.
// The browser calls the Anthropic API directly with the user's own key, kept in localStorage.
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
      ? `${p.name} [keuze: ${p.items.map((x, i) => `${i}=${x}`).join(', ')}]`
      : `${p.name} [${p.min}..${p.max}${p.unit ? ' ' + p.unit : ''}${p.perUnit !== 1 ? `, stap ${p.perUnit}` : ''}]`));
    return `${k}: ${t.name}${origin ? ` (gemodelleerd naar ${origin})` : ''} — ${params.join('; ')}`;
  }).join('\n')).join('\n\n');
}

// The current sound in display units, so a request like "meer gain" can change it.
export function describe(state, defs) {
  return MODULES.map((m, i) => {
    const w = state.modules[i], t = defs[m][w[1]] ?? defs[m][0];
    return `${m}: ${w[0] ? 'aan' : 'uit'}, type ${w[1]} ${t.name}; `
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
  return `P${String(p.preset).padStart(3, '0')} ${p.name || '?'}: ${on.join('; ') || 'alles uit'}`;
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
    change: { type: 'boolean', description: 'true = een (aangepaste) klank voorstellen; false = alleen antwoorden, de klank blijft zoals hij is' },
    name: { type: 'string', description: 'Presetnaam, hoofdletters, hooguit 14 tekens ASCII' },
    explanation: { type: 'string', description: 'In het Nederlands. Bij een klank: twee tot vier zinnen over de keuzes. Bij alleen een antwoord: het antwoord' },
    modules: {
      type: 'array', description: 'Precies 9 modules, in de volgorde van de catalogus',
      items: {
        type: 'object', additionalProperties: false, required: ['module', 'on', 'type', 'params'],
        properties: {
          module: { type: 'string', enum: MODULES },
          on: { type: 'boolean' },
          type: { type: 'integer', description: 'Typenummer uit de catalogus' },
          params: {
            type: 'array',
            items: {
              type: 'object', additionalProperties: false, required: ['name', 'value'],
              properties: { name: { type: 'string' }, value: { type: 'number', description: 'In de eenheid van de catalogus; bij een keuze het nummer' } },
            },
          },
        },
      },
    },
  },
};

const SYSTEM = (cat) => `Je bent een ervaren gitaartechnicus en maakt klanken voor de Harley Benton DNAfx GiT Core multi-effect.
Het signaal loopt in deze volgorde: FX/COMP, DS/OD, AMP, CAB, NS GATE, EQ, MOD, DELAY, REVERB.
Kies alleen types en knoppen uit de catalogus hieronder, met waarden binnen het bereik. Geef van het gekozen type alle knoppen een waarde.
Zet modules die de klank niet nodig heeft uit. Kies een kast die bij de versterker past. AMP MST is het volume van de preset: houd die rond 50-70.
Vraagt de gebruiker om een aanpassing van de huidige klank ("meer gain", "delay weg"), verander dan alleen wat nodig is en laat de rest zoals het is.
Noemt de gebruiker een artiest, nummer of album, benader dan de bekende klank daarvan met wat het pedaal heeft.
Dit kan een gesprek zijn: eerdere vragen en jouw voorstellen staan erboven. Verwijst de gebruiker daarnaar ("zoals de eerste", "terug naar de vorige maar met meer galm"), gebruik dan dat voorstel als basis.
Elke vraag bevat de klank zoals die nu op het pedaal staat; de gebruiker kan daar zelf knoppen aan veranderd hebben.
Stelt de gebruiker een vraag die geen andere klank vraagt ("wat doet PRES?", "waarom klinkt dit dun?", "welke fabriekspreset lijkt op Slash?"), zet change dan op false, geef het antwoord in explanation en laat modules leeg.
Hieronder staan ook de fabriekspresets van dit pedaal en de eigen presets van de gebruiker. Gebruik ze als voorbeelden van wat op dit pedaal goed klinkt, en als de gebruiker ernaar verwijst ("zoals P012", "mijn NOFX PUNK").

# Catalogus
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
  const user = { role: 'user', content: `${note ? note + '\n\n' : ''}Huidige klank:\n${describe(state, defs)}\n\nVraag: ${request}` };
  if (!key) throw new Error('nog geen API-sleutel ingesteld (knop Sleutel)');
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
        ...(lib?.factory ? [{ type: 'text', text: `# Fabriekspresets\n${lib.factory}`, cache_control: { type: 'ephemeral' } }] : []),
        ...(lib?.user ? [{ type: 'text', text: `# Eigen presets van de gebruiker\n${lib.user}` }] : []),
      ],
      messages: [...history, user],
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
  if (body.stop_reason === 'refusal') throw new Error('Claude weigert dit verzoek');
  if (body.stop_reason === 'max_tokens') throw new Error('antwoord was te lang en is afgebroken');
  const text = body.content?.find((c) => c.type === 'text')?.text;
  if (!text) throw new Error('leeg antwoord');
  return { answer: JSON.parse(text), turn: [user, { role: 'assistant', content: body.content }] };
}

// Quick refinements under the chat; a click sends them as a message.
const CHIPS = ['meer gain', 'minder gain', 'warmer', 'helderder', 'meer galm', 'minder galm', 'delay erbij', 'delay weg', 'cleaner', 'meer volume'];
const HELLO = 'Omschrijf een klank of noem een voorbeeld ("warme blues zoals SRV", "The Edge"). '
  + 'Daarna kun je bijsturen: "meer galm", "zoals de eerste maar met delay". Elk voorstel staat meteen op het pedaal.';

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
    const wait = add(el('div', { className: 'msg wait', textContent: 'Claude denkt na…' }));
    try {
      const before = getState();
      const { answer, turn } = await askClaude(text, before, defs, basedOn, chat, note, getLibrary());
      chat.push(...turn); note = '';
      if (answer.change === false) {   // just an answer, the sound stays
        wait.replaceWith(el('div', { className: 'msg bot', textContent: answer.explanation ?? '' }));
        status('antwoord van Claude', 'ok');
        return;
      }
      const sound = toState(answer, defs, before);
      const s = { name: sound.name, sound: structuredClone(sound), before: structuredClone(before) };
      const n = suggestions.length + 1;
      const again = el('button', { textContent: 'Gebruik deze', title: 'Deze klank weer op het pedaal zetten' });
      again.onclick = () => use(s, s.sound, `(De gebruiker koos weer voorstel ${n}, "${s.name}".)`);
      const back = el('button', { textContent: 'Terug', title: 'De klank van vóór dit voorstel terugzetten' });
      back.onclick = () => { use(null, s.before, `(De gebruiker heeft voorstel ${n} teruggedraaid.)`); };
      s.node = el('div', { className: 'msg bot' }, el('b', { textContent: `${n}. ${sound.name}` }),
        answer.explanation ?? '', el('div', { className: 'acts' }, again, back));
      wait.replaceWith(s.node);
      suggestions.push(s);
      setState(sound);
      mark(s);
      status(`klank "${sound.name}" gemaakt`, 'ok');
    } catch (e) {
      wait.replaceWith(el('div', { className: 'msg err', textContent: `Mislukt: ${e.message}` }));
      status(`klank maken mislukt: ${e.message}`, 'err');
    } finally {
      log.scrollTop = log.scrollHeight;
      busy = false; $('aiGo').disabled = false;
    }
  }

  $('chatForm').onsubmit = (e) => { e.preventDefault(); const t = $('aiText').value; $('aiText').value = ''; send(t); };
  $('aiText').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('chatForm').requestSubmit(); } };
  $('chips').replaceChildren(...CHIPS.map((c) => { const b = el('button', { type: 'button', textContent: c }); b.onclick = () => send(c); return b; }));
  $('aiNew').onclick = () => { chat = []; note = ''; suggestions.length = 0; hello(); status('nieuw gesprek'); };
  const showKey = () => { $('aiKey').textContent = getKey() ? 'Sleutel ✓' : 'Sleutel'; };
  $('aiKey').onclick = () => {
    const k = prompt('Anthropic API-sleutel (wordt alleen in deze browser bewaard; leeg = verwijderen):', '');
    if (k !== null) { setKey(k.trim()); showKey(); }
  };
  $('chatToggle').onclick = () => localStorage.setItem('nochat', document.body.classList.toggle('nochat') ? '1' : '');
  document.body.classList.toggle('nochat', !!localStorage.getItem('nochat'));
  showKey();
  hello();
}
