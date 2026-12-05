// Shows the version (written by the Pages workflow into version.json) and a bar when a newer one is online.
const $ = (id) => document.getElementById(id);
const CHECK_EVERY = 10 * 60 * 1000;   // ms; GitHub Pages caches for 10 minutes anyway
const fetchVersion = () => fetch('version.json', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null)).then((j) => j?.version ?? null).catch(() => null);

const current = await fetchVersion();
$('version').textContent = `Version ${current ?? 'dev'}.`;   // no version.json when run locally

async function check() {
  if (!current || document.hidden) return;
  const latest = await fetchVersion();
  if (latest && latest !== current) $('update').hidden = false;
}
$('updateReload').onclick = () => location.reload();
setInterval(check, CHECK_EVERY);
document.addEventListener('visibilitychange', check);
