// First-visit welcome: how to connect. Shown until "Don't show again" is ticked.
const $ = (id) => document.getElementById(id);
const KEY = 'dnafx-welcome-hidden';
const dlg = $('welcome');
const close = () => { if ($('wHide').checked) localStorage.setItem(KEY, '1'); dlg.close(); };
$('wLater').onclick = close;
$('wConnect').onclick = () => { close(); $('connect').click(); };   // keeps the user gesture WebHID needs
dlg.oncancel = close;                                               // Escape
if (!localStorage.getItem(KEY)) dlg.showModal();
