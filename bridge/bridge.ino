// DNAfx bridge, test 1: the ESP32-S2/S3 acts as USB host for the pedal and shows what happens on a web page.
// Wi-Fi: own network "DNAfx-bridge" (password dnafx-test), http://192.168.4.1. On /wifi you can enter your home
//   network (stored on the board, never in this code); then it is also at http://dnafx-bridge.local
//   /log         the log as plain text
//   /regs        USB controller registers (host mode, port power, D+/D- line state)
// Updates over Wi-Fi: POST the .bin to /update (curl -F firmware=@bridge.ino.bin http://<ip>/update).
//   /            log page (refreshes itself)
//   /send?cmd=b0&data=00   sends one command to the pedal (hex), e.g. cmd=00 = connect, cmd=b0&data=00 = current preset
// Build with "USB CDC On Boot" disabled: the USB port belongs to the pedal now. To flash again, hold BOOT while plugging in.
#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <HTTPUpdateServer.h>
#include "usb/usb_host.h"

static const char *AP_SSID = "DNAfx-bridge", *AP_PASS = "dnafx-test";
static const size_t LOG_MAX = 12000;   // characters kept on the page

WebServer web(80);
HTTPUpdateServer updater;
SemaphoreHandle_t logLock;
String logText;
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

// ---- USB host ----
usb_host_client_handle_t client;
usb_device_handle_t dev = nullptr;
volatile uint8_t newAddr = 0;
volatile bool gone = false;
int hidIf = -1; uint8_t epIn = 0, epOut = 0; uint16_t mpsIn = 64;
usb_transfer_t *xIn = nullptr, *xOut = nullptr;

void onIn(usb_transfer_t *t) {
  if (t->status == USB_TRANSFER_STATUS_COMPLETED) {
    if (t->actual_num_bytes) logHex("IN ", t->data_buffer, t->actual_num_bytes > 0 ? min(t->actual_num_bytes, (int)(t->data_buffer[0] + 1)) : 0);
  } else logf("IN transfer status %d", t->status);
  if (dev && !gone) usb_host_transfer_submit(t);
}

void onOut(usb_transfer_t *t) {
  if (t->status != USB_TRANSFER_STATUS_COMPLETED) logf("OUT transfer status %d", t->status);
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
  if (epOut) {   // interrupt OUT endpoint
    memcpy(xOut->data_buffer, report, 64); xOut->num_bytes = 64; xOut->bEndpointAddress = epOut;
    xOut->device_handle = dev; xOut->callback = onOut;
    return usb_host_transfer_submit(xOut) == ESP_OK;
  }
  // no OUT endpoint: HID SET_REPORT (output, id 0) over the control pipe
  usb_setup_packet_t *s = (usb_setup_packet_t *)xOut->data_buffer;
  s->bmRequestType = 0x21; s->bRequest = 0x09; s->wValue = 0x0200; s->wIndex = hidIf; s->wLength = 64;
  memcpy(xOut->data_buffer + sizeof(usb_setup_packet_t), report, 64);
  xOut->num_bytes = sizeof(usb_setup_packet_t) + 64; xOut->bEndpointAddress = 0;
  xOut->device_handle = dev; xOut->callback = onOut;
  return usb_host_transfer_submit_control(client, xOut) == ESP_OK;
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
  usb_host_transfer_alloc(mpsIn, 0, &xIn);
  xIn->device_handle = dev; xIn->bEndpointAddress = epIn; xIn->callback = onIn; xIn->num_bytes = mpsIn;
  usb_host_transfer_submit(xIn);
  usb_host_transfer_alloc(sizeof(usb_setup_packet_t) + 64, 0, &xOut);
  delay(500);                    // the pedal ignores a connect sent right after enumeration
  sendFrame(0x00, nullptr, 0);   // connect: the pedal should answer with cmd 01 (name + versions)
}

void closeDevice() {
  logf("pedal disconnected");
  if (hidIf >= 0) usb_host_interface_release(client, dev, hidIf);
  if (xIn) { usb_host_transfer_free(xIn); xIn = nullptr; }
  if (xOut) { usb_host_transfer_free(xOut); xOut = nullptr; }
  usb_host_device_close(client, dev);
  dev = nullptr; hidIf = -1; epIn = epOut = 0; gone = false;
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
void handleRoot() {
  xSemaphoreTake(logLock, portMAX_DELAY); String body = logText; xSemaphoreGive(logLock);
  web.send(200, "text/html",
    "<!doctype html><meta name=viewport content='width=device-width'><meta http-equiv=refresh content=2>"
    "<title>DNAfx bridge</title><body style='font:13px monospace;background:#16181c;color:#ddd'>"
    "<p><a style='color:#f2a93b' href='/send?cmd=00'>send connect</a> &middot; "
    "<a style='color:#f2a93b' href='/send?cmd=b0&data=00'>read current preset</a> &middot; "
    "<a style='color:#f2a93b' href='/wifi'>home Wi-Fi</a></p><pre>" + body + "</pre>");
}

void handleLog() {
  xSemaphoreTake(logLock, portMAX_DELAY); String body = logText; xSemaphoreGive(logLock);
  web.send(200, "text/plain", body);
}

// Raw USB OTG controller state, to see whether a device is electrically there at all.
void handleRegs() {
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
  if (web.method() == HTTP_POST) {
    Preferences p; p.begin("bridge", false);
    p.putString("ssid", web.arg("ssid")); p.putString("pass", web.arg("pass")); p.end();
    web.send(200, "text/html", "<meta name=viewport content='width=device-width'><body style='font:15px system-ui'>Saved. Restarting; then open http://dnafx-bridge.local on your home network.");
    delay(500); ESP.restart();
  }
  web.send(200, "text/html",
    "<!doctype html><meta name=viewport content='width=device-width'><title>Wi-Fi</title>"
    "<body style='font:15px system-ui;background:#16181c;color:#ddd;padding:1rem'><h3>Home Wi-Fi</h3>"
    "<form method=post><p>Network<br><input name=ssid autocapitalize=off></p>"
    "<p>Password<br><input name=pass type=password></p><button>Save and restart</button></form>"
    "<p>Leave the network empty to use only the board's own network.</p>");
}

void handleSend() {
  uint8_t data[56]; int n = 0;
  String hex = web.arg("data");
  for (int i = 0; i + 1 < (int)hex.length() && n < (int)sizeof data; i += 2) data[n++] = strtol(hex.substring(i, i + 2).c_str(), nullptr, 16);
  sendFrame(strtol(web.arg("cmd").c_str(), nullptr, 16), data, n);
  web.sendHeader("Location", "/"); web.send(303);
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
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t) { logf("home Wi-Fi: http://%s  (http://dnafx-bridge.local)", WiFi.localIP().toString().c_str()); },
               ARDUINO_EVENT_WIFI_STA_GOT_IP);
  Preferences p; p.begin("bridge", true);
  String ssid = p.getString("ssid", ""), pass = p.getString("pass", ""); p.end();
  if (ssid.length()) { WiFi.begin(ssid.c_str(), pass.c_str()); logf("joining home Wi-Fi \"%s\"...", ssid.c_str()); }
  MDNS.begin("dnafx-bridge");
  MDNS.addService("http", "tcp", 80);
  web.on("/", handleRoot); web.on("/send", handleSend); web.on("/log", handleLog); web.on("/wifi", handleWifi); web.on("/regs", handleRegs); updater.setup(&web); web.begin();
  logf("bridge started, Wi-Fi %s, http://%s", AP_SSID, WiFi.softAPIP().toString().c_str());
  usb_host_config_t hc = {}; hc.skip_phy_setup = false; hc.intr_flags = ESP_INTR_FLAG_LEVEL1; hc.enum_filter_cb = onEnumFilter;
  esp_err_t r = usb_host_install(&hc);
  logf("USB host: %s. Waiting for the pedal...", esp_err_to_name(r));
  xTaskCreate(hostLibTask, "usblib", 4096, nullptr, 2, nullptr);
  xTaskCreate(clientTask, "usbclient", 6144, nullptr, 3, nullptr);
}

void loop() { web.handleClient(); delay(2); }
