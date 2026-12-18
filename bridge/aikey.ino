// Anthropic API key kept on the board for the sound assistant, so a phone or iPad fetches it instead of typing it.
// Only with a board password: GET /aikey asks for it (digest auth), and removing the password deletes the key.
// ponytail: plain HTTP, so the key crosses the Wi-Fi unencrypted when fetched; fine at home, not on a shared network.

String aiKeyRead() {
  Preferences p; p.begin("bridge", true);
  String k = p.isKey("aikey") ? p.getString("aikey", "") : "";
  p.end(); return k;
}
void aiKeyClear() { Preferences p; p.begin("bridge", false); p.remove("aikey"); p.end(); }

// The /wifi form posts aikey (store) or noaikey (remove); false when the post is about something else.
bool aiKeyPost(const char *page) {
  if (!web.hasArg("aikey") && !web.hasArg("noaikey")) return false;
  String k = web.arg("aikey"); k.trim();
  const char *msg;
  if (!adminPass.length()) msg = "Set a board password first: without one the key is not stored.";
  else if (web.hasArg("noaikey")) { aiKeyClear(); msg = "API key removed from the board."; }
  else if (!k.length() || k.length() > 300) msg = "That does not look like an API key; nothing stored.";
  else { Preferences p; p.begin("bridge", false); p.putString("aikey", k); p.end(); msg = "API key stored. In the editor: Key button, then the board password."; }
  logf("api key: %s", msg);
  web.send(200, "text/html; charset=utf-8", String(page) + msg + " <a href=/wifi>back</a>");
  return true;
}

String aiKeyForm() {
  String h = "<h3>API key for the sound assistant</h3>";
  if (!adminPass.length()) return h + "<p><small>Needs a board password: set one above first. The key is only stored, and only handed out, behind that password.</small></p>";
  bool stored = aiKeyRead().length();
  return h + "<p>Stored on the board: on a phone or iPad, the Key button fetches it after asking the board password. "
    "It crosses your Wi-Fi unencrypted when fetched, so only use this on your own network. Removing the board password deletes the key.</p>" +
    (stored ? "<p>Stored &#10003;</p><form method=post><input type=hidden name=noaikey value=1><button>Remove key</button></form>" : "") +
    "<form method=post><p><input name=aikey type=password autocomplete=off required placeholder='sk-ant-...'></p><button>" +
    (stored ? "Replace key" : "Store key") + "</button></form>";
}

void handleAiKey() {
  if (!adminPass.length()) { web.send(403, "text/plain", "no board password set"); return; }
  if (!guard()) return;
  String k = aiKeyRead();
  web.sendHeader("Cache-Control", "no-store");
  k.length() ? web.send(200, "text/plain", k) : web.send(404, "text/plain", "no key stored");
}
