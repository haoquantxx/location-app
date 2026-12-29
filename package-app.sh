#!/bin/sh
set -eu
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
APP="$ROOT/GeoTeleport.app"
OUT="$ROOT/public/downloads/GeoTeleport-macOS-arm64.zip"
if [ ! -d "$APP" ]; then
  echo "GeoTeleport.app is missing. Run ./build.sh first." >&2
  exit 1
fi
mkdir -p "$(dirname "$OUT")"
rm -f "$OUT"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$OUT"
echo "Created $OUT"
