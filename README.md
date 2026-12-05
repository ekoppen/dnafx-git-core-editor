# DNAfx GiT Core editor

Een eigen editor in de browser voor de **Harley Benton DNAfx GiT Core** gitaar-multi-effect.
Hij praat via USB rechtstreeks met het pedaal (WebHID), zonder drivers of installatie.
De drumcomputer zit er bewust niet in.

> Onafhankelijk project, **geen officieel product** van Harley Benton of Thomann. Gebruik op eigen risico en
> maak eerst een back-up. Merk- en versterkernamen zijn van hun eigenaars en staan er alleen ter vergelijking
> ("gemodelleerd naar"). Licentie: MIT, zie `LICENSE`.

## Wat kan het

- Huidige preset lezen; wijzigingen gaan meteen naar het pedaal
- Pedalboard-weergave: versterker bovenaan (in de keten een smalle AMP-schakel met aan/uit), de andere
  modules als stompboxen met kabels; NS GATE t/m REVERB staan in een vak "effect loop" (na de versterker);
  voetschakelaar = aan/uit, knop zijwaarts slepen, naam klikken voor het pedaal groot in een popup
  met alle knoppen en het type. Versterkers tonen het merk waarnaar ze gemodelleerd zijn
- Zijbalk met presets in te klappen (☰)
- **Klank-assistent** (chat rechts, in te klappen met het AI-icoon rechtsboven): omschrijf een klank of noem een
  voorbeeld ("warme blues zoals SRV") en stuur bij in gesprek ("meer galm") of met snelknoppen.
  Elk voorstel staat meteen op het pedaal; bij elk antwoord **Gebruik deze** en **Terug**.
  Zie *Klank maken met Claude* hieronder
- Favoriete klanken: met één klik bewaren en terugzetten (bewaard in deze browser, niet op het pedaal);
  als bestand te bewaren en weer te openen, bijvoorbeeld om mee te nemen naar een andere computer
- Alle 9 effectmodules: aan/uit, type kiezen, alle knoppen
- Draai je aan het pedaal zelf, dan beweegt de app mee
- Preset kiezen via ◀ ▶ of de lijst met alle 200 presetnamen
- Volume per preset (AMP MST); ingangs- en OTG-niveau (voor alle presets) als knoppen bij IN en OUT op het pedalboard
- Expressiepedaal achteraan op het pedalboard; klik erop voor de instellingen
- Klank opslaan op het pedaal met naam, in een eigen preset (P151–P200)
- Na een aanpassing verschijnt onderin een balk met **Opslaan in P…** (de huidige eigen preset, of bij een
  fabriekspreset het gekozen doel) en **Herstel** (het pedaal laadt de opgeslagen versie opnieuw)
- `.phb`-bestanden openen (meteen hoorbaar), bewaren, en via **Opslaan in** naar het pedaal sturen
- Back-up van alle presets naar één bestand, en terugzetten
- Eigen presets P151–P200 leegmaken, alle modules uit en naam EMPTY: allemaal via het prullenbak-icoon boven de lijst,
  of één plek via de rechtermuisknop in de lijst. Kan pas na een back-up
- Rechtermuisknop op een eigen preset: huidige klank daar opslaan of de plek leegmaken;
  op een fabriekspreset: kopiëren naar het gekozen doel (naast de opslaanknop) als startpunt
- Knoppen zijn met het toetsenbord te bedienen: Tab naar een knop (oranje rand), dan pijltjestoetsen

**Fabriekspresets P001–P150 worden nooit overschreven.** Opslaan kan alleen in P151–P200,
en bij terugzetten van een back-up worden P001–P150 overgeslagen.

## Starten

Open **https://ekoppen.github.io/dnafx-git-core-editor/** in **Chrome of Edge** (Safari en Firefox kunnen geen WebHID),
sluit het pedaal aan op de **USB-B**-poort en klik op de stekker linksboven (die wordt groen als er verbinding is).
Er is geen installatie of account nodig; alles draait in je browser.

Als app installeren: klik in Chrome op het installeer-icoon rechts in de adresbalk (of ⋮ → Opslaan en delen →
Pagina installeren als app). Je krijgt een eigen venster en een icoon in het Dock.

### Zelf draaien (ontwikkelen)

```bash
cd web
python3 -m http.server 8765
```

Open http://localhost:8765. WebHID werkt alleen via `localhost` of `https`, niet door `index.html` direct te openen.
Na een wijziging: herladen met **Cmd+Shift+R**. Elke push naar `main` test de code en zet `web/` op GitHub Pages.

## Klank maken met Claude

Nodig: een eigen Anthropic API-sleutel (console.anthropic.com → API Keys). Klik op **Sleutel** en plak hem;
hij wordt alleen in deze browser bewaard (localStorage) en gaat alleen naar `api.anthropic.com`.

- Bij elke vraag gaan je omschrijving, de huidige klank, de lijst met alle types en knoppen en (zodra ze
  gelezen zijn) de namen en instellingen van alle presets op het pedaal naar Anthropic. De fabriekspresets
  dienen als voorbeelden; je kunt ernaar verwijzen ("zoals P012", "mijn NOFX PUNK").
- Een vraag zonder klankwens ("wat doet PRES?") krijgt alleen een antwoord; de klank blijft dan staan.
- Model: Claude Opus 5.5, met automatisch terugvallen op een ander model als het verzoek geweigerd wordt.
  De lijst met types wordt gecachet, zodat herhaalde vragen goedkoper zijn.
- Elk antwoord wordt gecontroleerd: onbekende modules en types worden genegeerd, waarden buiten het bereik
  worden begrensd.
- Het voorstel is een startpunt: het model kent veel versterkers en bekende klanken, maar luistert niet.
- Het is een gesprek: Claude krijgt je eerdere vragen en voorstellen mee, dus "zoals de eerste maar met
  delay" werkt. Met **Gebruik deze** zet je een eerder voorstel terug, met **Terug** de klank van ervóór;
  beide worden bij de volgende vraag aan Claude gemeld. **Nieuw** begint opnieuw; herladen van de pagina
  ook (het gesprek wordt niet bewaard). Een lang gesprek maakt elke vraag iets duurder.

## Testen

```bash
node tests/protocol.test.mjs
```

Test de berichtopbouw, het controlegetal, het uitlezen van een echt antwoord van het pedaal,
presetrecords en het openen/bewaren van `tests/JEM 800 OD.phb`.

## Opbouw

| Bestand | Doel |
|---|---|
| `web/protocol.js` | USB-protocol: berichten bouwen en ontleden |
| `web/model.js` | Effectdefinities en omzetten van/naar `.phb` |
| `web/app.js` | Gebruikersinterface en communicatie |
| `web/board.js` | Pedalboard-weergave (versterker, stompboxen, kabels) |
| `web/favorites.js` | Favoriete klanken (localStorage) |
| `web/ai.js` | Klank maken met Claude (omschrijving → preset) |
| `web/types.json` | Alle effecttypes met hun knoppen en bereiken (eigen opbouw) |
| `tests/` | Tests (Node, geen extra pakketten) |

## USB-protocol

Uit de officiële macOS-app (V1.0.0) gehaald en voor een deel met het pedaal gecontroleerd.

- USB-HID, VID `0x0483`, PID `0x5703`, rapporten van 64 bytes: `[lengte, tot 63 bytes data]`
- Bericht: `AA 55 | lengte (LE, = 1 + data) | cmd | data | CRC16 (big-endian)`
- CRC: CCITT (poly `0x1021`, start 0) over lengte + cmd + data, daarna geïnverteerd
- Antwoorden van het pedaal hebben het cmd-nummer met bit 7 uit (`0x96` → `0x16`)

| Cmd | Data | Doel | Getest |
|---|---|---|---|
| `00` | – | Verbinden, antwoord `01` = naam + versies | ✅ |
| `B0` | `00` | Huidige preset opvragen, antwoord `30` | ✅ |
| `96` | preset (1–200) | Preset kiezen | ✅ |
| `82`+n | 16-bit waarden | Module n wijzigen (n = 0–8) | ✅ |
| `B4` | pagina, `00` | Pagina op display (6+n = module n) | ✅ |
| `A4` | niveau (0–21), `00` | Ingangsniveau | ✅ |
| `97` | preset, naam (14) | Huidige instellingen opslaan (niet gebruikt) | – |
| `C1` → `A0` | `00` | Alle presets opvragen, antwoorden `20` | ✅ |
| `A1` | preset | Eén preset opvragen, antwoord `21` | – |
| `C3` | presetrecord (159) | Preset schrijven, antwoord `43` (opslaan, wissen, terugzetten) | ✅ |
| `98` / `B3` | 3 waarden | Expressiepedaal | – |
| `A7` | niveau (0–21), `00` | OTG-uitgangsniveau | – |

**Module-volgorde:** FX/COMP, DS/OD, AMP, CAB, NS GATE, EQ, MOD, DELAY, REVERB.
Elke module bestaat uit 16-bit waarden `[aan/uit, type, knop0, knop1, …]` (6, 5, 8, 7, 5, 11, 9, 9, 6 stuks).

**Presetrecord (159 bytes):** presetnummer, naam (14 bytes), 9 modules (132 bytes),
6 waarden expressiepedaal (MODULE_CTRL, PARA_CTRL, FUN_SWITCH, VOL_SWITCH, VOL_MIN, VOL_MAX).

**Waarden:** knoppen met een negatief bereik (EQ, PITCH) worden opgeslagen vanaf 0 (EQ: 16 = 0 dB).
Delay-tijd staat in ms; in `.phb`-bestanden staat die min 40, net als in de officiële app.

## Beperkingen

- De MASTER-knop op het pedaal is analoog en niet via USB te bedienen of uit te lezen.
- `web/types.json` bevat alleen feitelijke gegevens (namen, bereiken, eenheden) in een eigen opbouw.
