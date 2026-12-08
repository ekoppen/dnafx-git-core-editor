#!/bin/sh
# Copies the editor (the committed files in web/) to the bridge board. Usage: bridge/upload-app.sh [host]
# Board password set? BRIDGE_PASS=... bridge/upload-app.sh [host]
set -e
H=${1:-dnafx-bridge.local}
cd "$(dirname "$0")/../web"
for f in $( (git ls-files .; echo bridge.js) | sort -u); do
  curl -fsS ${BRIDGE_PASS:+-u admin:$BRIDGE_PASS} -F "file=@$f;filename=$f" "http://$H/files" >/dev/null && echo "  $f"
done
V=$(mktemp); echo "{\"version\":\"bridge-$(git rev-parse --short HEAD)\"}" > "$V"
curl -fsS ${BRIDGE_PASS:+-u admin:$BRIDGE_PASS} -F "file=@$V;filename=version.json" "http://$H/files" >/dev/null; rm "$V"
echo "done: http://$H"
