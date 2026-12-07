// Wi-Fi bridge (ESP32 board, see bridge/): when the editor is served by the board, or opened with ?bridge=<host>,
// this stands in for WebHID. The board passes the same 64-byte reports over a websocket, so app.js needs no changes.
const param = new URLSearchParams(location.search).get('bridge');
const onBoard = location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const host = param || (onBoard ? location.hostname : null);
const CONNECT_TIMEOUT = 4000;   // ms to wait for the board to report the pedal

let current = null;   // one connection at a time: a reconnect closes the old one

function requestDevice() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${host}:81/ws`);
    const old = current; current = ws; old?.close();
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send('hello');   // the board answers with the pedal state
    let device = null;
    const fail = setTimeout(() => { ws.close(); reject(new Error('the bridge does not see the pedal: is it on the USB port?')); }, CONNECT_TIMEOUT);
    const drop = () => {
      if (!device) return;
      const d = device; device = null;
      hid.dispatchEvent(Object.assign(new Event('disconnect'), { device: d }));
    };
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') {   // "pedal 1" / "pedal 0"
        if (e.data === 'pedal 0') return drop();
        if (device) return;
        clearTimeout(fail);
        device = Object.assign(new EventTarget(), {
          opened: true, productName: 'DNAfx GiT (Wi-Fi bridge)',
          open: async () => {},
          sendReport: async (_id, data) => {
            if (ws.readyState !== WebSocket.OPEN) throw new Error('lost the connection to the bridge');
            ws.send(data);
          },
        });
        return resolve([device]);
      }
      device?.dispatchEvent(Object.assign(new Event('inputreport'), { data: new DataView(e.data) }));
    };
    ws.onclose = () => { clearTimeout(fail); if (ws === current) drop(); reject(new Error(`cannot reach the bridge at ${host}`)); };
  });
}

const hid = Object.assign(new EventTarget(), { requestDevice });
if (host) Object.defineProperty(navigator, 'hid', { value: hid, configurable: true });
