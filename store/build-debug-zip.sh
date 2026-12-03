#!/bin/sh
# Builds a TEST zip with decision logging ("[OPT] ..." lines in the DevTools console). Not for the Store.
# Usage (from the repo root):  sh store/build-debug-zip.sh
set -e
VERSION=$(sed -n 's/.*"version": "\([^"]*\)".*/\1/p' extension/manifest.json | head -1)
OUT="opt-employer-checker-$VERSION-debug.zip"
TMP=$(mktemp -d)
cp -r extension/manifest.json extension/background.js extension/whatsnew.html extension/whatsnew.js extension/content extension/lib "$TMP"/
mkdir -p "$TMP/icons" && cp extension/icons/icon-16.png extension/icons/icon-32.png extension/icons/icon-48.png extension/icons/icon-128.png "$TMP/icons/"
cp store/debug/debug.js "$TMP/content/debug.js"
# load debug.js just before main.js
sed -i 's#"content/main.js"#"content/debug.js",\n        "content/main.js"#' "$TMP/manifest.json"
grep -q '"content/debug.js"' "$TMP/manifest.json"
rm -f "$OUT"
( cd "$TMP" && zip -q -r "$OLDPWD/$OUT" . )
rm -rf "$TMP"
echo "Built $OUT (debug build: not for the Store)"
