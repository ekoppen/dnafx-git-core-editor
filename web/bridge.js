// Wi-Fi bridge (ESP32 board, see bridge/): when the editor is served by the board, or opened with ?bridge=<host>,
// this stands in for WebHID. The board passes the same 64-byte reports over a websocket, so app.js needs no changes.
// The connection heals itself: a dropped or silent websocket (screen lock, Wi-Fi hiccup) is reopened in the
// background; only after GIVE_UP_MS without contact does the editor hear "disconnected".
const param = new URLSearchParams(location.search).get('bridge');
const onBoard = location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export const host = param || (onBoard ? location.hostname : null);
const CONNECT_TIMEOUT = 4000, PING_MS = 3000, STALE_MS = 8000, RETRY_MS = 1000, GIVE_UP_MS = 20000, SEND_WAIT_MS = 5000;

let ws = null, device = null, lastMsg = 0, lostSince = 0;
const hid = new EventTarget();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function dropDevice() {
  if (!device) return;
  const d = device; device = null;
  hid.dispatchEvent(Object.assign(new Event('disconnect'), { device: d }));
}

// Opens a websocket; onPedal runs when the board reports the pedal (first connect only).
function open(onPedal) {
  const s = new WebSocket(`ws://${host}:81/ws`);
  s.binaryType = 'arraybuffer';
  s.onopen = () => s.send('hello');   // the board answers with the pedal state
  s.onmessage = (e) => {
    if (s !== ws) return;
    lastMsg = Date.now(); lostSince = 0;
    if (typeof e.data !== 'string') {   // one or more 64-byte reports
      for (let i = 0; i < e.data.byteLength; i += 64) device?.dispatchEvent(Object.assign(new Event('inputreport'), { data: new DataView(e.data, i, 64) }));
      return;
    }
    if (e.data === 'pedal 0') dropDevice();
    else if (e.data === 'pedal 1') onPedal?.();
  };
  s.onclose = () => { if (s === ws && device) setTimeout(() => { if (s === ws && device) reopen(); }, RETRY_MS); };
  return s;
}

function reopen() {
  const old = ws;
  ws = open();
  old?.close();
}

// Keep-alive: a ping every PING_MS (the board answers); silent too long means a dead connection.
setInterval(() => {
  if (!device || !ws) return;
  if (ws.readyState === WebSocket.OPEN) ws.send('ping');
  if (Date.now() - lastMsg < STALE_MS) return;
  lostSince ||= Date.now();
  if (Date.now() - lostSince > GIVE_UP_MS) { ws.close(); ws = null; return dropDevice(); }
  reopen();
}, PING_MS);
document.addEventListener('visibilitychange', () => {   // back from the background: check at once
  if (!document.hidden && device && ws?.readyState !== WebSocket.OPEN) reopen();
});

function requestDevice() {
  return new Promise((resolve, reject) => {
    device = null;                    // a reconnect from the editor starts over, without a disconnect event
    const old = ws;
    const fail = setTimeout(() => { ws?.close(); reject(new Error('no answer from the bridge, or it does not see the pedal')); }, CONNECT_TIMEOUT);
    ws = open(() => {
      if (device) return;
      clearTimeout(fail);
      lastMsg = Date.now(); lostSince = 0;
      device = Object.assign(new EventTarget(), {
        opened: true, productName: 'DNAfx GiT (Wi-Fi bridge)',
        open: async () => {},
        async sendReport(_id, data) {   // while reconnecting, wait a moment instead of failing
          for (const t0 = Date.now(); ws?.readyState !== WebSocket.OPEN; await sleep(100)) {
            if (device !== this || Date.now() - t0 > SEND_WAIT_MS) throw new Error('lost the connection to the bridge');
          }
          ws.send(data);
        },
      });
      resolve([device]);
    });
    old?.close();
  });
}
hid.requestDevice = requestDevice;

if (host) Object.defineProperty(navigator, 'hid', { value: hid, configurable: true });

// Gear in the header: the board's own settings page (Wi-Fi, board password, API key), in a new tab.
const gear = document.getElementById('boardSettings');
if (host && gear) { gear.hidden = false; gear.onclick = () => window.open(`http://${host}/wifi`, '_blank'); }
