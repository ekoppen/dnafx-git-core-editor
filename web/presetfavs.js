// Preset favourites for the phone view: up to 5 preset numbers. Via the Wi-Fi bridge they live on the board
// (favs.json, written through its /files upload), so every device sees the same ones; otherwise in this browser.
export const MAX_FAVS = 5;
const KEY = 'dnafx-preset-favs';

export const cleanFavs = (list) => (Array.isArray(list)
  ? [...new Set(list.filter((n) => Number.isInteger(n) && n >= 1 && n <= 200))].slice(0, MAX_FAVS)
  : []);

// Add or remove n; full = it was not added because the list is full.
export function toggleFav(list, n) {
  if (list.includes(n)) return { list: list.filter((x) => x !== n), full: false };
  if (list.length >= MAX_FAVS) return { list, full: true };
  return { list: [...list, n], full: false };
}

export async function loadFavs(host) {
  try {
    if (!host) return cleanFavs(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
    const r = await fetch(`http://${host}/favs.json`, { cache: 'no-store' });
    return r.ok ? cleanFavs(await r.json()) : [];   // 404 = none saved yet
  } catch { return []; }
}

// ponytail: last writer wins when two devices change favourites at once; fine for one player.
export async function saveFavs(host, list) {
  const json = JSON.stringify(cleanFavs(list));
  if (!host) { localStorage.setItem(KEY, json); return; }
  const form = new FormData();
  form.append('file', new Blob([json], { type: 'application/json' }), 'favs.json');
  await fetch(`http://${host}/files`, { method: 'POST', body: form });
}
