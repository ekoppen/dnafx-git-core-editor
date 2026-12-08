// Downloads the editor from the website into LittleFS: by itself when the board joins the home Wi-Fi and has no editor
// yet, and with the button on /debug. HTTPS with the built-in CA bundle, so nobody on the way can swap in other code.
// All files go to "<name>.new" first and replace the old ones only when every download worked.
// (HTTPClient, NetworkClientSecure and <vector> are included in bridge.ino: Arduino puts prototypes before this file)

static const char *EDITOR_URL = "https://ekoppen.github.io/dnafx-git-core-editor/";   // files.txt lists the files (CI)
static volatile bool fetching = false;

static bool plainName(const String &n) {
  if (!n.length() || n[0] == '.' || n.length() > 40) return false;
  for (char c : n) if (!isalnum((unsigned char)c) && c != '.' && c != '-' && c != '_') return false;
  return true;
}

// into != nullptr: keep the body in memory (the file list); else write it to /<name>.new
static bool download(HTTPClient &http, NetworkClientSecure &tls, const String &name, String *into) {
  if (!http.begin(tls, String(EDITOR_URL) + name)) { logf("editor: bad URL for %s", name.c_str()); return false; }
  int code = http.GET();
  bool ok = code == 200;
  if (!ok) {
    char why[100] = "";
    tls.lastError(why, sizeof why);
    logf("editor: %s -> %s %s", name.c_str(), code > 0 ? String(code).c_str() : http.errorToString(code).c_str(), why);
  }
  else if (into) *into = http.getString();
  else {
    File f = LittleFS.open("/" + name + ".new", "w");
    ok = f && http.writeToStream(&f) >= 0;
    f.close();
  }
  http.end();
  return ok;
}

void fetchTask(void *) {
  NetworkClientSecure tls;
  tls.useBuiltinCACertBundle();
  HTTPClient http;
  http.setReuse(true);
  String list;
  std::vector<String> names;
  bool ok = download(http, tls, "files.txt", &list);
  for (int i = 0; ok && i < (int)list.length();) {
    int e = list.indexOf('\n', i); if (e < 0) e = list.length();
    String n = list.substring(i, e); n.trim(); i = e + 1;
    if (plainName(n)) names.push_back(n); else if (n.length()) logf("editor: skipped name \"%s\"", n.c_str());
  }
  if (ok && names.empty()) { logf("editor: empty file list"); ok = false; }
  for (auto &n : names) if (ok) ok = download(http, tls, n, nullptr);
  for (auto &n : names) {
    if (ok) { LittleFS.remove("/" + n); LittleFS.rename("/" + n + ".new", "/" + n); }
    else LittleFS.remove("/" + n + ".new");
  }
  if (ok) logf("editor: updated, %d files", (int)names.size());
  else logf("editor: update failed, the old editor stays");
  fetching = false;
  vTaskDelete(nullptr);
}

void startFetch() {
  if (fetching) return;
  if (WiFi.status() != WL_CONNECTED) { logf("editor: no home Wi-Fi, set it on /wifi first"); return; }
  fetching = true;
  logf("editor: downloading from %s (internal RAM free %u, largest block %u)", EDITOR_URL,
       (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL), (unsigned)heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL));
  xTaskCreate(fetchTask, "fetch", 12288, nullptr, 1, nullptr);
}
