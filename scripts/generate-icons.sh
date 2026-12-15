#!/bin/sh
# Regenerate every PWA/favicon PNG from scripts/icon.svg (needs rsvg-convert).
set -eu
cd "$(dirname "$0")/.."
for spec in \
  "16:favicon-16x16" \
  "32:favicon-32x32" \
  "120:icon-120" \
  "152:icon-152" \
  "167:icon-167" \
  "180:apple-touch-icon" \
  "192:icon-192" \
  "512:icon-512"
do
  size=${spec%%:*}
  name=${spec#*:}
  rsvg-convert -w "$size" -h "$size" scripts/icon.svg -o "public/icons/$name.png"
done
echo "icons written to public/icons"
