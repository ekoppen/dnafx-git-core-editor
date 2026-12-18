<p align="center"><img src="web/icon.svg" width="96" height="96" alt=""></p>

<h1 align="center">DNAfx GiT Core Editor</h1>

<p align="center">Edit every sound on your Harley Benton DNAfx GiT Core — in the browser, over USB.</p>

<p align="center">
  <img alt="No install · Chrome &amp; Edge" src="https://img.shields.io/badge/no%20install-Chrome%20%26%20Edge-f2a93b?style=flat-square">
  <img alt="Factory presets protected" src="https://img.shields.io/badge/factory%20presets-protected-2e333b?style=flat-square">
  <img alt="AI sound assistant" src="https://img.shields.io/badge/AI-sound%20assistant-2e333b?style=flat-square">
  <img alt="MIT license, unofficial" src="https://img.shields.io/badge/license-MIT%20%C2%B7%20unofficial-2e333b?style=flat-square">
</p>

<p align="center"><b><a href="https://ekoppen.github.io/dnafx-git-core-editor/">Open the editor →</a></b> &nbsp;·&nbsp; <a href="#get-started-in-3-steps">How to connect</a> &nbsp;·&nbsp; <a href="#faq">FAQ</a></p>

> **Work in progress.** Most of it is tested on a real pedal, but not everything yet — see [Status](#status).

![The editor: amp on top, the effect chain as a pedalboard, the sound assistant on the right](docs/board.jpg)

| **A real pedalboard** | **Describe a sound** | **Tuner** | **Safe by design** |
|---|---|---|---|
| All 9 modules as stompboxes. Drag a knob, hit a footswitch, and the pedal follows instantly — and the other way round. | "Warm blues like SRV", then "more reverb". Claude builds it from the pedal's own types, with your own API key. | Tune on the pedal's USB audio, with alternate tunings. The effects switch off while you tune and come back after. | Factory presets P001–P150 are never written. Back up all 200 presets to one file and restore any time. |

## Get started in 3 steps

1. Open **[the editor](https://ekoppen.github.io/dnafx-git-core-editor/)** in **Chrome or Edge** on Mac, Windows or Linux.
2. Connect the pedal's **USB-C** port to your computer.
3. Click the **plug** top left and pick the pedal. It turns green, and all presets are read.

Then make a backup first: the archive icon above the preset list saves all 200 presets to one file.

| A pedal, opened large | First visit | On a phone (Wi-Fi bridge) |
|---|---|---|
| ![A delay pedal opened large with all its knobs](docs/pedal.jpg) | ![The welcome screen with three steps](docs/welcome.jpg) | ![The phone view: current preset, previous/next, volume and the preset list](docs/phone.jpg) |

> Independent project, **not an official product** of Harley Benton or Thomann. Use at your own risk and
> make a backup first. Brand and amp names belong to their owners and are only used for comparison
> ("modelled on"). License: MIT, see `LICENSE`.

## Status

Tested on a real DNAfx GiT Core: connecting, reading the current preset and all 200 presets, selecting presets,
changing modules, types and knobs, the input level, and saving to a user preset.

Not yet tested on a real pedal: **Revert**, copying a factory preset, clearing and restoring user presets,
the **expression pedal** settings and switching effects off while tuning. The OTG level and the pedal as audio input work. They use commands taken from the official
editor and are expected to work. Tried them? Please open an issue with what happened.

The editor shows its version at the bottom of the page. When a newer version is published while it is open,
a bar offers to reload.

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
- Volume per preset (AMP MST); input level at IN on the board; at the end of the board the **USB AUDIO** unit:
  the pedal's USB audio (OTG) level, which is what the computer hears for the tuner and recording (0 = silent,
  shown as MUTE), with a display that shows the tuner's note; click it to open the tuner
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
- **Tuner** (waveform icon top right, or click the display on USB AUDIO): alternate tunings (drop D/C/B,
  E♭/D/C standard, DADGAD, open D/E/G/C) or chromatic, with an input level meter that also shows small in the
  header while it runs. It listens to the pedal's USB audio. While the tuner is open all effects are switched off
  for a clean signal, and switched back exactly as they were when you close it (nothing is saved; can be turned off)
- Installable as a desktop app

**Factory presets P001–P150 are never overwritten.** Saving only works in P151–P200, and restoring a
backup skips P001–P150.

## Install as an app

To install it as an app: click the install icon on the right of Chrome's address bar (or ⋮ → Cast, save and
share → Install page as app). You get its own window and a Dock / taskbar icon.

## iPad and iPhone: the Wi-Fi bridge

iPads and iPhones have no WebHID, so they cannot talk to the pedal over USB. A small ESP32-S2 board (about €5)
sits between the pedal and your Wi-Fi: it is the USB host for the pedal and serves the editor itself. Install it from
the browser on [the install page](https://ekoppen.github.io/dnafx-git-core-editor/install.html) (Chrome or Edge on a
computer). Firmware: `bridge/` (S2 tested, S3 experimental); GitHub Actions builds it on every push.
Power the board before you plug in the pedal: a pedal that is already on keeps the board from starting
(press RST on the board if that happens).
A board password (set on `/wifi`, user `admin`) protects the settings, log and updates; the editor never needs it.
With a password set: `BRIDGE_PASS=... bridge/upload-app.sh <board>`.
With a password set, `/wifi` can also keep your Anthropic API key for the sound assistant: on a phone or iPad the
*Key* button then fetches it after asking the board password, instead of you typing the key. It is only stored and
handed out behind that password (removing the password deletes it), and it crosses your Wi-Fi unencrypted when
fetched: use it on your own network only.

**Switching presets remotely** (Home Assistant, Stream Deck, any software that can open a URL):

| URL | Does |
|---|---|
| `http://dnafx-bridge.local/preset?n=12` | select P012 |
| `http://dnafx-bridge.local/preset?n=next` / `?n=prev` | next / previous preset (wraps 200 ↔ 1) |
| `http://dnafx-bridge.local/preset` | only report |

Every call answers `{"preset":12,"pedal":true}` (`null` until the pedal has reported a preset). No password needed:
anyone on your Wi-Fi can switch presets, just as anyone there can open the editor. Home Assistant:

```yaml
rest_command:
  dnafx_preset:
    url: "http://dnafx-bridge.local/preset?n={{ n }}"
```

On a phone the editor shows its own screen: presets, volume, up to 5 favourites (kept on the board, so every device
sees the same ones), the sound assistant, and the full editor under *Edit*.

## Running it yourself (development)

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

## FAQ

**Which browsers work?**
Chrome and Edge (and most other Chromium-based browsers) on Mac, Windows, Linux and ChromeOS.
Safari and Firefox don't support WebHID, so they can't talk to the pedal. Phones and tablets: not supported.

**The pedal doesn't show up when I click the plug.**
Use a data USB cable on the pedal's **USB-C** port (not the charging-only kind), close the official editor
(only one program can talk to the pedal at a time) and try another USB port. On Linux you may need a udev
rule for vendor `0483`, product `5703`.

**Can this break my pedal or my presets?**
Factory presets P001–P150 are never written: the editor refuses to. Saving, copying, clearing and restoring
only touch P151–P200. Make a backup first (archive icon above the preset list); you can restore it at any time.

**Where is my Anthropic API key stored? Does it survive updates?**
Only in your own browser (localStorage), never on a server of this project or GitHub. It is sent only to
`api.anthropic.com`, with each question. It survives updates of the editor and installing it as an app.
It is gone when you clear the site data for `ekoppen.github.io`, in a private/incognito window, and in another
browser or on another computer: paste it again there. Note that all `*.github.io` pages of the same GitHub
user share this storage. Remove the key with **Key** → leave the field empty.

**What does the sound assistant cost?**
The editor is free. The assistant uses your own Anthropic account and is billed per question by Anthropic,
usually a few cents to roughly ten cents; a long conversation costs a bit more per question. Without a key everything else works.

**What does the assistant send to Anthropic?**
Your question, the current sound, the list of effect types and knobs, and (once read) the names and settings
of the presets on your pedal. Nothing else, and nothing is sent until you ask something.

**Where are my favorites?**
In this browser too. Use the download icon in the favorites bar to save them to a file and the folder icon
to load them elsewhere.

**The tuner or level meter hears nothing from the pedal.**
Check LEVEL on the USB AUDIO unit at the end of the board: at 0 the pedal sends no USB audio (the display shows
MUTE). Also pick the pedal as input in the tuner, and allow microphone access when Chrome asks.

**Is the drum machine supported?** No, deliberately not.

**Is this made by Harley Benton?** No, it's an independent project. Bugs and ideas: open an issue.

## Tests

```bash
node tests/protocol.test.mjs
node tests/phone.test.mjs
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
| `web/listen.js` | Tuner panel: input, level meter, effects off while tuning |
| `web/tuner.js` | Tuner: pitch detection and tunings |
| `web/phone.js` | Phone screen (≤ 600px): presets, volume, favourites, tabs |
| `web/presetfavs.js` | Phone favourites (preset numbers, on the bridge or in the browser) |
| `web/bridge.js` | WebHID stand-in that talks to the Wi-Fi bridge over a websocket |
| `web/install.html` | Browser installer for the bridge (ESP Web Tools) |
| `bridge/` | Bridge firmware (Arduino, ESP32-S2/S3), partition table, `upload-app.sh` |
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
| `A7` | level (0–21), `00` | OTG output level (USB audio) | ✅ |

**Module order:** FX/COMP, DS/OD, AMP, CAB, NS GATE, EQ, MOD, DELAY, REVERB.
Each module is a list of 16-bit values `[on/off, type, knob0, knob1, …]` (6, 5, 8, 7, 5, 11, 9, 9, 6 values).

**Preset record (159 bytes):** preset number, name (14 bytes), 9 modules (132 bytes),
6 expression pedal values (MODULE_CTRL, PARA_CTRL, FUN_SWITCH, VOL_SWITCH, VOL_MIN, VOL_MAX).

**Values:** knobs with a negative range (EQ, PITCH) are stored from 0 (EQ: 16 = 0 dB).
Delay time is in ms; in `.phb` files it is stored minus 40, like the official app does.

## Limitations

- The MASTER knob on the pedal is analog and can't be read or set over USB.
- `web/types.json` holds only factual data (names, ranges, units) in this project's own layout.
