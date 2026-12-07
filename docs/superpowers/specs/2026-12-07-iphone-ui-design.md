# Telefoonweergave (iPhone)

## Waarom
De editor werkt via de Wi-Fi-bridge stabiel op iPad en iPhone. Op een iPhone is de huidige weergave niet bruikbaar: het
pedaalbord en de werkbalk zijn te klein. Op de telefoon wil je tijdens het spelen vooral **presets wisselen en het volume
regelen**, en soms de **assistent** een sound laten maken. Bewerken mag, maar pas na een tik.

## Doelen
- Een eigen telefoonscherm op smalle schermen (≤ 600px breed). Daarop staan:
  - de verbindingsstatus;
  - het presetnummer en een grote naam;
  - grote knoppen "vorige" en "volgende";
  - een grote volumeschuif;
  - een lijst om presets te kiezen.
- Een tabbalk onderin: **Presets | Assistent | Bewerken**.
  - Presets: het telefoonscherm.
  - Assistent: het bestaande assistentpaneel (#chat), schermvullend.
  - Bewerken: de bestaande weergave (pedaalbord, knoppen draaien met je vinger).
- De lijst toont eerst de favorieten (het bestaande #favs), daarna de eigen presets P151–P200. De fabriekspresets
  P001–P150 zitten ingeklapt onder "Fabriekspresets" en zijn met een zoekveld te doorzoeken. De zoekfunctie filtert de
  hele lijst op naam of nummer.

## Wat het niet is
- Geen nieuwe bewerkfuncties. Bewerken gebruikt de bestaande weergave.
- Geen nieuwe protocolcommando's.
- Geen tweede pagina.

## Wat het nooit mag
- Fabriekspresets (P001–P150) overschrijven. Dit scherm slaat niets op; opslaan blijft in "Bewerken".
- Een andere iPad- of desktopweergave opleveren. Boven 600px verandert er niets.

## Belangrijk om te weten
- "Volume" is het **presetvolume**: de master van het AMP-blok, per preset opgeslagen. Dezelfde schuif als #vol in de
  werkbalk. De MASTER-knop op het pedaal is analoog en daar kan de app niet bij. Een gewijzigd volume maakt de preset
  "niet opgeslagen", net als nu. Het telefoonscherm toont dan een kleine melding met een knop **Opslaan**, alleen voor
  P151–P200. Dat is dezelfde knop als #quickSave.

## Aanpak
De gekozen aanpak is **A: een aparte telefoonweergave op dezelfde pagina**. Hij gebruikt dezelfde verbinding, presetlijst,
assistent en favorieten.

Bekeken en niet gekozen:
- **B: alleen CSS.** Zonder nieuwe code komen er geen grote vorige/volgende-knoppen, geen tabbalk en geen goede
  volumeschuif.
- **C: een losse `phone.html`.** De verbinding, presets en assistent zouden dubbel moeten. Er kan bovendien maar één
  verbinding met het pedaal tegelijk zijn.

**Bij nalezen van de code:** er hoeft in `app.js` (499 regels) niets te veranderen. Het telefoonscherm stuurt de
bestaande bedieningselementen aan en leest hun stand:

| Telefoon             | Bestaand element                                                    |
|----------------------|---------------------------------------------------------------------|
| vorige / volgende    | `#prev.click()` / `#next.click()`                                   |
| volumeschuif         | `#vol` waarde zetten + `input`-event; volgen via `#volOut` (MutationObserver) |
| presetlijst          | knoppen in `#list` (MutationObserver); tik = de originele knop `.click()`. `.cur` = huidige preset, tekst "005 Naam" |
| status               | `#status` (MutationObserver)                                        |
| verbinden            | `#connect.click()`                                                  |
| niet opgeslagen      | `#unsaved` (hidden-attribuut volgen), knop = `#quickSave.click()`   |
| favorieten           | het element `#favs` verhuist naar het telefoonscherm zolang dat open is |

## Bestanden
- `web/phone.js` (nieuw, ruim onder 500 regels): bouwt het scherm en de tabbalk en koppelt alles via de tabel
  hierboven.
- `web/mobile.js`: laadt `phone.js` alleen bij `matchMedia('(max-width: 600px)')`. Tussen 600 en 900px blijft het
  huidige gedrag met uitschuifpanelen.
- `web/index.html`: CSS voor het telefoonscherm en de tabbalk. Er komt een class op body, `phone-presets`,
  `phone-chat` of `phone-edit`, die bepaalt wat zichtbaar is. De tabbalk houdt rekening met
  `env(safe-area-inset-bottom)`.

## Aan de bouwer (mijn keuzes, aan te passen)
- De grens is 600px. Draaien naar liggend boven 600px geeft de gewone weergave; dat is acceptabel.
- De laatst gekozen tab wordt niet onthouden. Starten gebeurt altijd op Presets.
- Voor de presetnaam gebruiken we de tekst van de `.cur`-knop in `#list`. Een naam die nog niet is opgeslagen toont
  daardoor de oude naam; dat is prima voor spelen.
- Vóór "alle presets lezen" toont de lijst "…" als naam, net als nu.
- Testen:
  - in de iframe-testpagina op 390×844, met een frame dat **niet** met het echte pedaal verbonden is;
  - `node tests/protocol.test.mjs` moet blijven slagen;
  - daarna op de echte iPhone via de bridge.
