# DNAfx GiT Core editor

A browser editor for the **Harley Benton DNAfx GiT Core** guitar multi-effect.
It talks to the pedal directly over USB (WebHID): no drivers, no installation.
The drum machine is deliberately left out.

**Open it: https://ekoppen.github.io/dnafx-git-core-editor/** (Chrome or Edge)

> Independent project, **not an official product** of Harley Benton or Thomann. Use at your own risk and
> make a backup first. Brand and amp names belong to their owners and are only used for comparison
> ("modelled on"). License: MIT, see `LICENSE`.

## Features

- Reads the current preset; every change goes to the pedal straight away
- Pedalboard view: the amp on top (a slim AMP link with on/off in the chain), the other modules as
  stompboxes with patch cables; NS GATE to REVERB sit in an "effects loop" zone (after the amp).
  Footswitch = on/off, drag a knob sideways, click a pedal's name to open it large with all knobs and its type.
  Amps show the brand they are modelled on
- Collapsible preset sidebar
- **Sound assistant** (chat on the right, toggled with the AI icon top right): describe a sound or name an
  example ("warm blues like SRV") and fine-tune it in conversation ("more reverb") or with quick buttons.
  Every suggestion goes straight to the pedal; each answer has **Use this** and **Undo**.
  See *Making sounds with Claude* below
- Favorite sounds: save and recall with one click (stored in this browser, not on the pedal);
  save them to a file and open them again, for example on another computer
- All 9 effect modules: on/off, type, every knob
- Turn a knob on the pedal and the app follows
- Select presets with the arrows or from the list of all 200 preset names
- Volume per preset (AMP MST); input and OTG level (for all presets) as knobs at IN and OUT on the board
- Expression pedal at the end of the board; click it for its settings
- Save a sound with a name to a user preset (P151–P200)
- After a change a bar appears with **Save to P…** (the current user preset, or the chosen target for a
  factory preset) and **Revert** (the pedal reloads the stored version)
- Open `.phb` files (audible straight away), save them, and send them to the pedal with save
- Backup of all presets to one file, and restore
- Clear user presets P151–P200 (all modules off, name EMPTY): all of them with the trash icon above the list,
  or one slot with a right-click in the list. Only after a backup
- Right-click a user preset: save the current sound there or clear it;
  right-click a factory preset: copy it to the chosen target (next to the save button) as a starting point
- Keyboard: Tab to a knob (orange outline), then use the arrow keys
- Installable as a desktop app

**Factory presets P001–P150 are never overwritten.** Saving only works in P151–P200, and restoring a
backup skips P001–P150.

## Getting started

Open **https://ekoppen.github.io/dnafx-git-core-editor/** in **Chrome or Edge** (Safari and Firefox have no
WebHID), connect the pedal to its **USB-B** port and click the plug icon top left (it turns green when connected).
Nothing to install, no account; everything runs in your browser.

To install it as an app: click the install icon on the right of Chrome's address bar (or ⋮ → Cast, save and
share → Install page as app). You get its own window and a Dock / taskbar icon.

### Running it yourself (development)

```bash
cd web
python3 -m http.server 8765
```

Open http://localhost:8765. WebHID only works on `localhost` or `https`, not by opening `index.html` directly.
After a change: reload with **Cmd+Shift+R** (Ctrl+Shift+R). Every push to `main` runs the tests and
publishes `web/` to GitHub Pages.

## Making sounds with Claude

You need your own Anthropic API key (console.anthropic.com → API Keys). Click **Key** and paste it;
it is stored only in this browser (localStorage) and only sent to `api.anthropic.com`.

- With every question, your text, the current sound, the list of all types and knobs and (once read) the
  names and settings of all presets on your pedal are sent to Anthropic. The factory presets serve as
  examples; you can refer to them ("like P012", "my NOFX PUNK").
- A question that doesn't ask for a sound ("what does PRES do?") only gets an answer; the sound stays.
- Write in any language; Claude answers in the same language.
- Model: Claude Opus 5.5, automatically falling back to another model if the request is declined.
  The type list is cached, so follow-up questions cost less.
- Every answer is checked: unknown modules and types are ignored, out-of-range values are clamped.
- A suggestion is a starting point: the model knows many amps and famous sounds, but it can't listen.
- It's a conversation: Claude gets your earlier questions and suggestions, so "like the first one but with
  delay" works. **Use this** puts an earlier suggestion back, **Undo** the sound from before it; both are
  passed on to Claude with the next question. **New** starts over, and so does reloading the page
  (the conversation is not stored). A long conversation makes each question a bit more expensive.

## Tests

```bash
node tests/protocol.test.mjs
```

Covers message framing, the checksum, parsing a real dump from the pedal, preset records,
opening/saving `tests/JEM 800 OD.phb`, and how Claude's answers are checked.

## Layout

| File | Purpose |
|---|---|
| `web/protocol.js` | USB protocol: building and parsing messages |
| `web/model.js` | Effect definitions and `.phb` conversion |
| `web/app.js` | User interface and communication |
| `web/board.js` | Pedalboard view (amp, stompboxes, cables) |
| `web/favorites.js` | Favorite sounds (localStorage) |
| `web/ai.js` | Making sounds with Claude (description → preset) |
| `web/types.json` | All effect types with their knobs and ranges |
| `tests/` | Tests (Node, no extra packages) |

## USB protocol

Worked out from the official macOS app (V1.0.0) and partly verified on the pedal.

- USB HID, VID `0x0483`, PID `0x5703`, 64-byte reports: `[length, up to 63 bytes of data]`
- Message: `AA 55 | length (LE, = 1 + data) | cmd | data | CRC16 (big-endian)`
- CRC: CCITT (poly `0x1021`, init 0) over length + cmd + data, then inverted
- Replies from the pedal have the cmd number with bit 7 cleared (`0x96` → `0x16`)

| Cmd | Data | Purpose | Tested |
|---|---|---|---|
| `00` | – | Connect, reply `01` = name + versions | ✅ |
| `B0` | `00` | Request current preset, reply `30` | ✅ |
| `96` | preset (1–200) | Select preset | ✅ |
| `82`+n | 16-bit values | Change module n (n = 0–8) | ✅ |
| `B4` | page, `00` | Page on the display (6+n = module n) | ✅ |
| `A4` | level (0–21), `00` | Input level | ✅ |
| `97` | preset, name (14) | Store current settings (not used) | – |
| `C1` → `A0` | `00` | Request all presets, replies `20` | ✅ |
| `A1` | preset | Request one preset, reply `21` | – |
| `C3` | preset record (159) | Write preset, reply `43` (save, clear, restore) | ✅ |
| `98` / `B3` | 3 values | Expression pedal | – |
| `A7` | level (0–21), `00` | OTG output level | – |

**Module order:** FX/COMP, DS/OD, AMP, CAB, NS GATE, EQ, MOD, DELAY, REVERB.
Each module is a list of 16-bit values `[on/off, type, knob0, knob1, …]` (6, 5, 8, 7, 5, 11, 9, 9, 6 values).

**Preset record (159 bytes):** preset number, name (14 bytes), 9 modules (132 bytes),
6 expression pedal values (MODULE_CTRL, PARA_CTRL, FUN_SWITCH, VOL_SWITCH, VOL_MIN, VOL_MAX).

**Values:** knobs with a negative range (EQ, PITCH) are stored from 0 (EQ: 16 = 0 dB).
Delay time is in ms; in `.phb` files it is stored minus 40, like the official app does.

## Limitations

- The MASTER knob on the pedal is analog and can't be read or set over USB.
- `web/types.json` holds only factual data (names, ranges, units) in this project's own layout.
