// DNAfx bridge: the ESP32-S2/S3 is USB host for the pedal and passes its HID reports to the editor over Wi-Fi,
// so the editor also works on an iPad or iPhone (no WebHID there).
// Wi-Fi: own network "DNAfx-bridge" (password dnafx-test), http://192.168.4.1. On /wifi you can enter your home
//   network (stored on the board, never in this code); then it is also at http://dnafx-bridge.local
//   /            the editor (files in LittleFS: fetched from the website, see fetch.ino, or upload-app.sh), else the log page
//   ws://<board>:81/ws   64-byte HID reports, both ways (binary). The editor sends text "hello" (and "ping"); the board answers
//                "pedal 1" / "pedal 0", and sends that again when the pedal comes or goes
//   /debug       log page (refreshes itself);  /log  the log as plain text
//   /regs        USB controller registers (host mode, port power, D+/D- line state)
//   /send?cmd=b0&data=00   sends one command to the pedal (hex), e.g. cmd=00 = connect, cmd=b0&data=00 = current preset
//   /files       POST multipart: stores files for the editor;  /update  POST the firmware .bin
//   /fetch       POST: download the editor from the website again (button on /debug)
// Board password (set on /wifi, kept in NVS): user "admin", asked for by /debug /log /regs /send /wifi /fetch /files /update.
//   Without one set they are open. The editor and favs.json (via /files) never need it. Forgotten: install the board again.
// Build with "USB CDC On Boot" disabled: the USB port belongs to the pedal now. To flash again, hold BOOT while plugging in.
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <HTTPUpdateServer.h>
#include <LittleFS.h>
#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <vector>
#include <esp_http_server.h>
#include <lwip/sockets.h>
#include "usb/usb_host.h"

static const char *AP_SSID = "DNAfx-bridge", *AP_PASS = "dnafx-test";
static const size_t LOG_MAX = 12000;   // characters kept on the page

WebServer web(80);
HTTPUpdateServer updater;
SemaphoreHandle_t logLock;
String logText;
uint32_t nIn = 0, nOut = 0, nDrop = 0;   // reports from / to the pedal, reports lost (queue full)
String adminPass;   // empty: no password set
RTC_NOINIT_ATTR uint32_t bootCount;   // survives restarts, not power loss (garbage on first power on: reset below)

void logf(const char *fmt, ...) {
  char line[200];
  va_list ap; va_start(ap, fmt); vsnprintf(line, sizeof line, fmt, ap); va_end(ap);
  xSemaphoreTake(logLock, portMAX_DELAY);
  logText += String(millis() / 1000.0, 1) + "s  " + line + "\n";
  if (logText.length() > LOG_MAX) logText.remove(0, logText.length() - LOG_MAX);
  xSemaphoreGive(logLock);
}

void logHex(const char *label, const uint8_t *b, int n) {
  String s; char h[4];
  for (int i = 0; i < n; i++) { snprintf(h, sizeof h, "%02x ", b[i]); s += h; }
  logf("%s (%d) %s", label, n, s.c_str());
}

// ESP-IDF error messages (e.g. from USB enumeration) go to the web log too
int logVprintf(const char *fmt, va_list ap) {
  char line[200]; int n = vsnprintf(line, sizeof line, fmt, ap);
  for (int i = strlen(line) - 1; i >= 0 && (line[i] == '\n' || line[i] == '\r'); i--) line[i] = 0;
  if (line[0]) logf("idf: %s", line);
  return n;
}

// ---- protocol: AA 55 | len LE (=1+data) | cmd | data | CRC16 BE (CCITT 0x1021, init 0, inverted) ----
uint16_t crc16(const uint8_t *b, int n) {
  uint16_t c = 0;
  for (int i = 0; i < n; i++) { c ^= b[i] << 8; for (int k = 0; k < 8; k++) c = (c & 0x8000) ? (c << 1) ^ 0x1021 : c << 1; }
  return ~c;
}

// ---- websocket to the editor (esp_http_server on port 81) ----
httpd_handle_t wsd = nullptr;

// Sends to one socket, or to every websocket client with fd < 0. The payload is copied: sending happens later.
int wsSend(int fd, const void *b, size_t n, httpd_ws_type_t type) {
  if (!wsd) return 0;
  size_t count = 8; int fds[8];
  if (fd >= 0) { fds[0] = fd; count = 1; }
  else if (httpd_get_client_list(wsd, &count, fds) != ESP_OK) return 0;
  int sent = 0;
  for (size_t i = 0; i < count; i++) {
    if (httpd_ws_get_fd_info(wsd, fds[i]) != HTTPD_WS_CLIENT_WEBSOCKET && fd < 0) continue;
    void *copy = malloc(n); if (!copy) continue;
    memcpy(copy, b, n);
    httpd_ws_frame_t f = {}; f.type = type; f.payload = (uint8_t *)copy; f.len = n; f.final = true;
    if (httpd_ws_send_data_async(wsd, fds[i], &f, [](esp_err_t, int, void *a) { free(a); }, copy) == ESP_OK) sent++;
    else free(copy);
  }
  return sent;
}
int apps() {   // editors connected now
  size_t n = 8; int fds[8], k = 0;
  if (!wsd || httpd_get_client_list(wsd, &n, fds) != ESP_OK) return 0;
  for (size_t i = 0; i < n; i++) k += httpd_ws_get_fd_info(wsd, fds[i]) == HTTPD_WS_CLIENT_WEBSOCKET;
  return k;
}

// ---- USB host ----
usb_host_client_handle_t client;
usb_device_handle_t dev = nullptr;
volatile uint8_t newAddr = 0;
volatile bool gone = false;
int hidIf = -1; uint8_t epIn = 0, epOut = 0; uint16_t mpsIn = 64;
const int N_IN = 8;              // IN transfers kept queued: the pedal drops a report when nobody polls in time
usb_transfer_t *xIn[N_IN] = {}, *xOut = nullptr;
QueueHandle_t outQ, inQ;   // inQ: 64-byte reports from the pedal, for the editor
             // 64-byte reports waiting for the pedal; the client task sends them one at a time
volatile bool outBusy = false, pedalReady = false;
volatile int curPreset = 0;   // last preset the pedal reported (reply 0x16), 0 = not known yet

void queueReport(const uint8_t *r) {
  if (xQueueSend(outQ, r, 0) != pdTRUE) nDrop++;
  if (client) usb_host_client_unblock(client);   // wake the client task to send it now
}

// Passes pedal reports to the editor, up to BATCH per websocket message (one small message per report overflowed
// the web server's work queue during the preset stream). The editor splits a message into 64-byte reports.
void wsTask(void *) {
  const int BATCH = 16;
  static uint8_t buf[BATCH * 64];
  for (;;) {
    xQueueReceive(inQ, buf, portMAX_DELAY);
    int k = 1;
    while (k < BATCH && xQueueReceive(inQ, buf + k * 64, 0) == pdTRUE) k++;
    if (!apps()) {   // no editor: log the start of each frame
      for (int i = 0; i < k; i++) if (buf[i * 64 + 1] == 0xaa && buf[i * 64 + 2] == 0x55) logHex("IN ", buf + i * 64, 24);
      continue;
    }
    for (int tries = 0; !wsSend(-1, buf, k * 64, HTTPD_WS_TYPE_BINARY); tries++) {
      if (tries == 50) { nDrop += k; logf("websocket busy: %d reports lost", k); break; }
      vTaskDelay(pdMS_TO_TICKS(5));
    }
  }
}

void onIn(usb_transfer_t *t) {
  uint8_t b[64]; int n = t->status == USB_TRANSFER_STATUS_COMPLETED ? min(t->actual_num_bytes, 64) : -1;
  if (n > 0) memcpy(b, t->data_buffer, n);
  if (dev && !gone) usb_host_transfer_submit(t);   // poll again first, then pass it on
  if (n < 0) { logf("IN transfer status %d", t->status); return; }
  if (!n) return;
  nIn++;
  memset(b + n, 0, 64 - n);
  if (b[1] == 0xaa && b[2] == 0x55 && b[5] == 0x16) curPreset = b[6];   // [chunk len] aa 55 len len cmd data
  if (xQueueSend(inQ, b, 0) != pdTRUE) nDrop++;   // wsTask passes it on
}

void onOut(usb_transfer_t *t) {
  outBusy = false;
  if (t->status != USB_TRANSFER_STATUS_COMPLETED) logf("OUT transfer status %d", t->status);
}

void submitReport(const uint8_t *report) {
  nOut++; outBusy = true;
  esp_err_t r;
  if (epOut) {   // interrupt OUT endpoint
    memcpy(xOut->data_buffer, report, 64); xOut->num_bytes = 64; xOut->bEndpointAddress = epOut;
    xOut->device_handle = dev; xOut->callback = onOut;
    r = usb_host_transfer_submit(xOut);
  } else {       // no OUT endpoint: HID SET_REPORT (output, id 0) over the control pipe
    usb_setup_packet_t *s = (usb_setup_packet_t *)xOut->data_buffer;
    s->bmRequestType = 0x21; s->bRequest = 0x09; s->wValue = 0x0200; s->wIndex = hidIf; s->wLength = 64;
    memcpy(xOut->data_buffer + sizeof(usb_setup_packet_t), report, 64);
    xOut->num_bytes = sizeof(usb_setup_packet_t) + 64; xOut->bEndpointAddress = 0;
    xOut->device_handle = dev; xOut->callback = onOut;
    r = usb_host_transfer_submit_control(client, xOut);
  }
  if (r != ESP_OK) { outBusy = false; logf("OUT submit: %s", esp_err_to_name(r)); }
}

bool sendFrame(uint8_t cmd, const uint8_t *data, int n) {
  if (!dev || hidIf < 0) { logf("send: no pedal"); return false; }
  uint8_t f[80]; int len = n + 1, i = 0;
  if (n > 63 - 7) { logf("send: too long"); return false; }   // ponytail: one report only, enough for test commands
  f[i++] = 0xaa; f[i++] = 0x55; f[i++] = len & 0xff; f[i++] = len >> 8; f[i++] = cmd;
  memcpy(f + i, data, n); i += n;
  uint16_t c = crc16(f + 2, i - 2); f[i++] = c >> 8; f[i++] = c & 0xff;
  uint8_t report[64] = {0}; report[0] = i; memcpy(report + 1, f, i);
  logHex("OUT", report + 1, i);
  queueReport(report);
  return true;
}

void openDevice(uint8_t addr) {
  if (usb_host_device_open(client, addr, &dev) != ESP_OK) { logf("open failed"); return; }
  const usb_device_desc_t *dd; usb_host_get_device_descriptor(dev, &dd);
  logf("device %04x:%04x  class %d", dd->idVendor, dd->idProduct, dd->bDeviceClass);
  // ponytail: no VID/PID filter (the pedal showed up as 34db:800a here, 0483:5703 on the Mac); any HID device is tried.
  if (dd->bDeviceClass == USB_CLASS_HUB) {   // hubs are handled by the host library
    usb_host_device_close(client, dev); dev = nullptr; return;
  }
  const usb_config_desc_t *cd; usb_host_get_active_config_descriptor(dev, &cd);
  int off = 0; const usb_standard_desc_t *d = (const usb_standard_desc_t *)cd;
  int curIf = -1, curClass = -1;
  while ((d = usb_parse_next_descriptor(d, cd->wTotalLength, &off))) {
    if (d->bDescriptorType == USB_B_DESCRIPTOR_TYPE_INTERFACE) {
      auto *i = (const usb_intf_desc_t *)d;
      curIf = i->bInterfaceNumber; curClass = i->bInterfaceClass;
      logf("interface %d alt %d class %d sub %d, %d endpoints", curIf, i->bAlternateSetting, curClass, i->bInterfaceSubClass, i->bNumEndpoints);
      if (curClass == 3 && hidIf < 0 && i->bAlternateSetting == 0) hidIf = curIf;
    } else if (d->bDescriptorType == USB_B_DESCRIPTOR_TYPE_ENDPOINT) {
      auto *e = (const usb_ep_desc_t *)d;
      logf("  endpoint %02x type %d size %d interval %d", e->bEndpointAddress, e->bmAttributes & 3, e->wMaxPacketSize, e->bInterval);
      if (curIf == hidIf && (e->bmAttributes & 3) == 3) {
        if (e->bEndpointAddress & 0x80) { epIn = e->bEndpointAddress; mpsIn = e->wMaxPacketSize; } else epOut = e->bEndpointAddress;
      }
    }
  }
  if (hidIf < 0 || !epIn) { logf("no HID interface with IN endpoint found"); return; }
  esp_err_t r = usb_host_interface_claim(client, dev, hidIf, 0);
  logf("claim HID interface %d: %s; IN %02x, OUT %s", hidIf, esp_err_to_name(r), epIn, epOut ? String(epOut, HEX).c_str() : "none (control)");
  if (r != ESP_OK) return;
  for (auto &x : xIn) {
    usb_host_transfer_alloc(mpsIn, 0, &x);
    x->device_handle = dev; x->bEndpointAddress = epIn; x->callback = onIn; x->num_bytes = mpsIn;
    usb_host_transfer_submit(x);
  }
  usb_host_transfer_alloc(sizeof(usb_setup_packet_t) + 64, 0, &xOut);
  delay(500);                    // the pedal ignores a connect sent right after enumeration
  sendFrame(0x00, nullptr, 0);   // connect: the pedal should answer with cmd 01 (name + versions)
  pedalReady = true;
  wsSend(-1, "pedal 1", 7, HTTPD_WS_TYPE_TEXT);
}

void closeDevice() {
  logf("pedal disconnected");
  if (hidIf >= 0) usb_host_interface_release(client, dev, hidIf);
  for (auto &x : xIn) if (x) { usb_host_transfer_free(x); x = nullptr; }
  if (xOut) { usb_host_transfer_free(xOut); xOut = nullptr; }
  usb_host_device_close(client, dev);
  dev = nullptr; hidIf = -1; epIn = epOut = 0; gone = false;
  pedalReady = outBusy = false; xQueueReset(outQ);
  wsSend(-1, "pedal 0", 7, HTTPD_WS_TYPE_TEXT);
}

void onClientEvent(const usb_host_client_event_msg_t *m, void *) {
  if (m->event == USB_HOST_CLIENT_EVENT_NEW_DEV) newAddr = m->new_dev.address;
  else if (m->event == USB_HOST_CLIENT_EVENT_DEV_GONE && m->dev_gone.dev_hdl == dev) gone = true;
}

// Called during enumeration once the device descriptor is read: shows how far enumeration gets.
bool onEnumFilter(const usb_device_desc_t *dd, uint8_t *config) {
  logf("enumerating %04x:%04x, %d configuration(s), max packet %d", dd->idVendor, dd->idProduct, dd->bNumConfigurations, dd->bMaxPacketSize0);
  *config = 1;
  return true;
}

void hostLibTask(void *) {
  for (;;) { uint32_t flags; usb_host_lib_handle_events(portMAX_DELAY, &flags); }
}

void clientTask(void *) {
  usb_host_client_config_t cfg = {};
  cfg.is_synchronous = false; cfg.max_num_event_msg = 5;
  cfg.async.client_event_callback = onClientEvent;
  usb_host_client_register(&cfg, &client);
  for (;;) {
    usb_host_client_handle_events(client, pdMS_TO_TICKS(50));
    uint8_t rep[64];
    if (pedalReady && !outBusy && !gone && xQueueReceive(outQ, rep, 0) == pdTRUE) submitReport(rep);
    if (newAddr && !dev) { uint8_t a = newAddr; newAddr = 0; logf("USB device found at address %d", a); openDevice(a); }
    if (gone && dev) closeDevice();
    static uint32_t lastCheck = 0; static int lastCount = -1;   // diagnostics: how many USB devices are on the bus
    if (millis() - lastCheck > 3000) {
      lastCheck = millis(); uint8_t addrs[8]; int n = 0;
      usb_host_device_addr_list_fill(sizeof addrs, addrs, &n);
      if (n != lastCount) { logf("devices on the bus: %d%s", n, n ? "" : " (nothing connected, or no 5 V on the USB port)"); lastCount = n; }
    }
  }
}

// ---- web ----
// ponytail: plain HTTP, so the password only keeps out people on the same Wi-Fi; digest auth keeps it off the air.
bool authorized() { return !adminPass.length() || web.authenticate("admin", adminPass.c_str()); }
bool guard() {
  if (authorized()) return true;
  web.requestAuthentication(DIGEST_AUTH, "DNAfx bridge", "Wrong password. Forgotten? Install the board again.");
  return false;
}

void handleDebug() {
  if (!guard()) return;
  xSemaphoreTake(logLock, portMAX_DELAY); String body = logText; xSemaphoreGive(logLock);
  body = "pedal " + String(pedalReady ? "ready" : "not connected") + " · editors " + apps() + " · reports in " + nIn + ", out " + nOut + ", lost " + nDrop + "\n\n" + body;
  web.send(200, "text/html; charset=utf-8",
    "<!doctype html><meta name=viewport content='width=device-width'><meta http-equiv=refresh content=2>"
    "<title>DNAfx bridge</title><body style='font:13px monospace;background:#16181c;color:#ddd'>"
    "<p><a style='color:#f2a93b' href='/send?cmd=00'>send connect</a> &middot; "
    "<a style='color:#f2a93b' href='/send?cmd=b0&data=00'>read current preset</a> &middot; "
    "<a style='color:#f2a93b' href='/wifi'>home Wi-Fi</a> &middot; "
    "<form method=post action=/fetch style=display:inline><button>update editor from the website</button></form></p><pre>" + body + "</pre>");
}

void handleRoot() {
  File f = LittleFS.open("/index.html");
  if (!f) return handleDebug();   // no editor uploaded yet
  web.sendHeader("Cache-Control", "no-cache");
  web.streamFile(f, "text/html"); f.close();
}

// Editor files, one multipart upload per file. Plain names only (no folders, no "..").
// favs.json is the one file anyone may write (the phone favourites), up to FAVS_MAX bytes.
File upFile; bool upDenied;
static const size_t FAVS_MAX = 256;
void handleUpload() {
  HTTPUpload &u = web.upload();
  bool open = u.filename == "favs.json";
  if (u.status == UPLOAD_FILE_START) {
    upDenied = !open && !authorized();
    if (upDenied) logf("upload refused (password): %s", u.filename.c_str());
    else if (u.filename.indexOf('/') < 0 && !u.filename.startsWith(".")) upFile = LittleFS.open("/" + u.filename, "w");
    else logf("upload refused: %s", u.filename.c_str());
  } else if (u.status == UPLOAD_FILE_WRITE && upFile) {
    if (open && !authorized() && u.totalSize > FAVS_MAX) { upFile.close(); LittleFS.remove("/favs.json"); upDenied = true; logf("favs.json too large"); }
    else upFile.write(u.buf, u.currentSize);
  }
  else if (u.status == UPLOAD_FILE_END && upFile) { upFile.close(); logf("file %s, %u bytes", u.filename.c_str(), (unsigned)u.totalSize); }
}

void handleLog() {
  if (!guard()) return;
  xSemaphoreTake(logLock, portMAX_DELAY); String body = logText; xSemaphoreGive(logLock);
  web.send(200, "text/plain", body);
}

// Raw USB OTG controller state, to see whether a device is electrically there at all.
void handleRegs() {
  if (!guard()) return;
  auto rd = [](uint32_t a) { return *(volatile uint32_t *)a; };
  const uint32_t U = 0x60080000, W = 0x3f439000;
  uint32_t gotg = rd(U + 0x000), gusb = rd(U + 0x00c), gint = rd(U + 0x014), hprt = rd(U + 0x440), wrap = rd(W);
  char out[600];
  snprintf(out, sizeof out,
    "GOTGCTL %08lx  GUSBCFG %08lx  GINTSTS %08lx  HPRT %08lx  USB_WRAP_OTG_CONF %08lx\n"
    "host mode: %s\nport power: %s\ndevice connected: %s\nport enabled: %s\nline state D+ %lu  D- %lu\nspeed: %lu (0 high, 1 full, 2 low)\n",
    (unsigned long)gotg, (unsigned long)gusb, (unsigned long)gint, (unsigned long)hprt, (unsigned long)wrap,
    gint & 1 ? "yes" : "NO", hprt & (1 << 12) ? "on" : "OFF", hprt & 1 ? "YES" : "no", hprt & 4 ? "yes" : "no",
    (unsigned long)((hprt >> 10) & 1), (unsigned long)((hprt >> 11) & 1), (unsigned long)((hprt >> 17) & 3));
  String body = out;
  usb_host_lib_info_t info; usb_host_lib_info(&info);
  body += "library: devices " + String(info.num_devices) + ", clients " + String(info.num_clients) + "\n";
  body += "HAINT " + String(rd(U + 0x414), HEX) + "  HAINTMSK " + String(rd(U + 0x418), HEX) + "  GINTMSK " + String(rd(U + 0x018), HEX) + "\n";
  for (int ch = 0; ch < 8; ch++) {
    uint32_t c = U + 0x500 + ch * 0x20;
    body += "ch" + String(ch) + " HCCHAR " + String(rd(c), HEX) + " HCINT " + String(rd(c + 8), HEX) + " HCTSIZ " + String(rd(c + 0x10), HEX) + "\n";
  }
  web.send(200, "text/plain", body);
}

// Home Wi-Fi: a form; the password goes straight into the board's flash (NVS), nowhere else.
void handleWifi() {
  if (!guard()) return;
  const char *page = "<meta name=viewport content='width=device-width'><body style='font:17px system-ui;padding:1rem'>";
  if (web.method() == HTTP_POST && aiKeyPost(page)) return;
  if (web.method() == HTTP_POST && !web.hasArg("ssid")) {   // the board-password form
    adminPass = web.hasArg("noadmin") ? "" : web.arg("admin");
    Preferences p; p.begin("bridge", false); p.putString("admin", adminPass); p.end();
    updater.updateCredentials("admin", adminPass);
    if (!adminPass.length()) aiKeyClear();   // the key is only kept behind a password
    logf("board password %s", adminPass.length() ? "set" : "removed");
    web.send(200, "text/html; charset=utf-8", String(page) + (adminPass.length() ? "Password set. User name: <b>admin</b>." : "Password removed, and the stored API key with it.") + " <a href=/wifi>back</a>");
    return;
  }
  if (web.method() == HTTP_POST) {
    Preferences p; p.begin("bridge", false);
    p.putString("ssid", web.arg("ssid")); p.putString("pass", web.arg("pass")); p.end();
    WiFi.disconnect();
    if (web.arg("ssid").length()) WiFi.begin(web.arg("ssid").c_str(), web.arg("pass").c_str());
    for (int i = 0; i < 60 && WiFi.status() != WL_CONNECTED && web.arg("ssid").length(); i++) delay(250);   // up to 15 s
    String ip = WiFi.localIP().toString();
    web.send(200, "text/html; charset=utf-8", String(page) + (
      WiFi.status() == WL_CONNECTED ? "Connected. Switch your phone back to your home Wi-Fi and open <b>http://" + ip + "</b> (write it down). "
        "The first time, the board downloads the editor: give it a minute." : "Saved, but not connected (yet). Check the name and password: join DNAfx-bridge again and open http://192.168.4.1/wifi"));
    return;
  }
  String home = WiFi.status() == WL_CONNECTED ? "<p>Connected to your home Wi-Fi: <b>http://" + WiFi.localIP().toString() + "</b></p>" : "";
  web.send(200, "text/html; charset=utf-8",
    "<!doctype html><meta name=viewport content='width=device-width'><title>Wi-Fi</title>"
    "<body style='font:15px system-ui;background:#16181c;color:#ddd;padding:1rem'><h3>Home Wi-Fi</h3>" + home +
    "<form method=post><p>Network<br><input name=ssid autocapitalize=off></p>"
    "<p>Password<br><input name=pass type=password></p><button>Save and connect</button></form>"
    "<p>Leave the network empty to use only the board's own network.</p>"
    "<h3>Board password</h3><p>For this page, updates and the log. User name <b>admin</b>. The editor never asks for it.</p>"
    "<form method=post><p><input name=admin type=password autocomplete=new-password required></p><button>Set password</button></form>" +
    String(adminPass.length() ? "<form method=post><input type=hidden name=noadmin value=1><button>Remove password</button></form>"
                              : "<p><small>Not set: anyone on your Wi-Fi can change the board.</small></p>") + aiKeyForm());
}

void handleSend() {
  if (!guard()) return;
  uint8_t data[56]; int n = 0;
  String hex = web.arg("data");
  for (int i = 0; i + 1 < (int)hex.length() && n < (int)sizeof data; i += 2) data[n++] = strtol(hex.substring(i, i + 2).c_str(), nullptr, 16);
  sendFrame(strtol(web.arg("cmd").c_str(), nullptr, 16), data, n);
  web.sendHeader("Location", "/debug"); web.send(303);
}

// Remote preset switching (Home Assistant, Stream Deck...): /preset?n=12, ?n=next, ?n=prev; /preset = status.
// Open like the editor's websocket, which can already do everything to the pedal.
void handlePreset() {
  web.sendHeader("Access-Control-Allow-Origin", "*");
  String a = web.arg("n");   // the web server drops arguments without a value, so no bare ?next
  int n = a.toInt();
  if (a == "next" || a == "prev") {
    if (!curPreset) { web.send(409, "application/json", "{\"error\":\"current preset not known yet, use n=1-200\"}"); return; }
    n = (curPreset + (a == "next" ? 0 : 198)) % 200 + 1;   // wraps 200 -> 1 and 1 -> 200
  } else if (web.hasArg("n") && (n < 1 || n > 200)) { web.send(400, "application/json", "{\"error\":\"n must be 1-200, next or prev\"}"); return; }
  if (n) {
    uint8_t d = n;
    if (!sendFrame(0x96, &d, 1)) { web.send(503, "application/json", "{\"error\":\"no pedal\"}"); return; }
    curPreset = n;
  }
  web.send(200, "application/json", String("{\"preset\":") + (curPreset ? String(curPreset) : "null") + ",\"pedal\":" + (dev ? "true" : "false") + "}");
}

esp_err_t onWs(httpd_req_t *req) {
  if (req->method == HTTP_GET) return ESP_OK;   // handshake (not called by every IDF version)
  uint8_t buf[64] = {0};
  httpd_ws_frame_t f = {}; f.payload = buf;
  if (httpd_ws_recv_frame(req, &f, 0) != ESP_OK || f.len > sizeof buf) return ESP_FAIL;   // closes the connection
  if (httpd_ws_recv_frame(req, &f, f.len) != ESP_OK) return ESP_FAIL;
  if (f.type == HTTPD_WS_TYPE_BINARY && pedalReady) queueReport(buf);
  if (f.type == HTTPD_WS_TYPE_TEXT) {   // "hello" (new editor) or "ping" (keep-alive): answer with the pedal state
    if (f.len == 5 && !memcmp(buf, "hello", 5)) logf("editor connected");
    wsSend(httpd_req_to_sockfd(req), pedalReady ? "pedal 1" : "pedal 0", 7, HTTPD_WS_TYPE_TEXT);
  }
  return ESP_OK;
}

void startWebsocket() {
  httpd_config_t c = HTTPD_DEFAULT_CONFIG();
  c.server_port = 81; c.ctrl_port = 32769; c.max_open_sockets = 4; c.lru_purge_enable = true;
  c.send_wait_timeout = 2;   // a dead editor socket must not hold up the others for long
  c.keep_alive_enable = true; c.keep_alive_idle = 5; c.keep_alive_interval = 2; c.keep_alive_count = 3;
  c.open_fn = [](httpd_handle_t, int fd) -> esp_err_t { int one = 1; setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof one); return ESP_OK; };
  c.close_fn = [](httpd_handle_t h, int fd) { if (httpd_ws_get_fd_info(h, fd) == HTTPD_WS_CLIENT_WEBSOCKET) logf("editor disconnected"); close(fd); };
  if (httpd_start(&wsd, &c) != ESP_OK) { logf("websocket server failed"); return; }
  httpd_uri_t u = {}; u.uri = "/ws"; u.method = HTTP_GET; u.handler = onWs; u.is_websocket = true;
  httpd_register_uri_handler(wsd, &u);
}

void setup() {
  logLock = xSemaphoreCreateMutex();
  esp_log_set_vprintf(logVprintf);
  esp_log_level_set("*", ESP_LOG_ERROR);   // Arduino sets NONE; we want USB enumeration errors on the page
  static const char *REASONS[] = {"unknown", "power on", "external pin", "software restart", "CRASH (panic)", "watchdog (int)",
    "watchdog (task)", "watchdog (other)", "deep sleep", "BROWNOUT (power dip)", "SDIO", "USB", "JTAG", "eFuse", "power glitch", "CPU lockup"};
  esp_reset_reason_t why = esp_reset_reason();
  if (why == ESP_RST_POWERON) bootCount = 0;
  bootCount++;
  logf("boot #%lu since power on, reason: %s", (unsigned long)bootCount, why < 16 ? REASONS[why] : "?");
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(AP_SSID, AP_PASS);
  WiFi.setSleep(false);   // modem sleep adds up to ~100 ms to every reply
  if (!LittleFS.begin(true)) logf("LittleFS failed");
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t) {
    logf("home Wi-Fi: http://%s  (http://dnafx-bridge.local)", WiFi.localIP().toString().c_str());
    if (!LittleFS.exists("/index.html")) startFetch();   // fresh board: get the editor from the website
  }, ARDUINO_EVENT_WIFI_STA_GOT_IP);
  Preferences p; p.begin("bridge", true);
  String ssid = p.getString("ssid", ""), pass = p.getString("pass", ""); adminPass = p.getString("admin", ""); p.end();
  if (ssid.length()) { WiFi.begin(ssid.c_str(), pass.c_str()); logf("joining home Wi-Fi \"%s\"...", ssid.c_str()); }
  MDNS.begin("dnafx-bridge");
  MDNS.addService("http", "tcp", 80);
  // In PSRAM when the board has it: internal RAM is needed for the HTTPS download of the editor (fetch.ino).
  outQ = xQueueCreateWithCaps(64, 64, MALLOC_CAP_SPIRAM); inQ = xQueueCreateWithCaps(256, 64, MALLOC_CAP_SPIRAM);
  if (!outQ) outQ = xQueueCreate(64, 64);
  if (!inQ) inQ = xQueueCreate(256, 64);
  web.on("/", handleRoot); web.on("/debug", handleDebug); web.on("/send", handleSend); web.on("/log", handleLog);
  web.on("/wifi", handleWifi); web.on("/regs", handleRegs); web.on("/preset", handlePreset); web.on("/aikey", handleAiKey);
  web.on("/fetch", HTTP_POST, [] { if (!guard()) return; startFetch(); web.sendHeader("Location", "/debug"); web.send(303); });
  web.on("/files", HTTP_POST, [] { upDenied ? web.send(401, "text/plain", "password needed") : web.send(200, "text/plain", "ok"); }, handleUpload);
  updater.setup(&web, "admin", adminPass);   // empty password: open
  web.serveStatic("/", LittleFS, "/", "no-cache");
  web.begin();
  startWebsocket();
  xTaskCreate(wsTask, "ws", 4096, nullptr, 3, nullptr);
  logf("bridge started, Wi-Fi %s, http://%s", AP_SSID, WiFi.softAPIP().toString().c_str());
  usb_host_config_t hc = {}; hc.skip_phy_setup = false; hc.intr_flags = ESP_INTR_FLAG_LEVEL1; hc.enum_filter_cb = onEnumFilter;
  esp_err_t r = usb_host_install(&hc);
  logf("USB host: %s. Waiting for the pedal...", esp_err_to_name(r));
  xTaskCreate(hostLibTask, "usblib", 4096, nullptr, 2, nullptr);
  xTaskCreate(clientTask, "usbclient", 6144, nullptr, 3, nullptr);
}

void loop() { web.handleClient(); delay(2); }
