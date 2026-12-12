// Preset list extras: hide the factory presets (P001-P150) and drag an own preset onto another to swap them.
// Factory rows carry the class "sys" (app.js renderList); each row's text starts with its number.
const KEY = 'dnafx-hide-factory';
const num = (b) => parseInt(b.textContent, 10);

export function initPresetList(list, toggle, swap) {
  const apply = (on) => {
    document.body.classList.toggle('nosys', on);
    toggle.setAttribute('aria-pressed', on);
  };
  apply(!!localStorage.getItem(KEY));
  toggle.onclick = () => {
    const on = !document.body.classList.contains('nosys');
    localStorage.setItem(KEY, on ? '1' : '');
    apply(on);
  };

  // Own presets are draggable; renderList rebuilds the rows, so mark them after every rebuild.
  new MutationObserver(() => list.querySelectorAll('button:not(.sys)').forEach((b) => { b.draggable = true; }))
    .observe(list, { childList: true });
  let from = null;
  const row = (e) => e.target.closest?.('button:not(.sys)');
  const unmark = () => list.querySelector('.dropto')?.classList.remove('dropto');
  list.addEventListener('dragstart', (e) => { from = row(e) && num(row(e)); e.dataTransfer.effectAllowed = 'move'; });
  list.addEventListener('dragover', (e) => {
    const b = row(e);
    if (!from || !b) return;
    e.preventDefault();
    if (!b.classList.contains('dropto')) { unmark(); b.classList.add('dropto'); }
  });
  list.addEventListener('dragend', () => { unmark(); from = null; });
  list.addEventListener('drop', (e) => {
    const b = row(e);
    e.preventDefault();
    unmark();
    if (from && b && num(b) !== from) swap(from, num(b));
    from = null;
  });
}
