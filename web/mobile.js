// Small screens: the preset list and the assistant are slide-over panels (CSS in index.html). They start closed
// and the preset list closes after picking a preset, so the board is visible again.
import './app.js';   // wait until app.js has applied the stored panel choices

const narrow = matchMedia('(max-width: 900px)');
if (narrow.matches) document.body.classList.add('noside', 'nochat');
document.getElementById('list').addEventListener('click', (e) => {
  if (narrow.matches && e.target.closest('button')) document.body.classList.add('noside');
});

// Phones: own screen with presets, volume and the assistant (phone.js); the editor stays under the Edit tab.
if (matchMedia('(max-width: 600px)').matches) (await import('./phone.js')).initPhone();
