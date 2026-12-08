#!/usr/bin/env bash
# Génère static/cgu/nova-cloud-cgu.pdf à partir de pdf-src/cgu-nova-cloud.md.
#
# Prérequis :
#   - les dépendances npm du dépôt (npm install) ;
#   - Chromium (impression HTML -> PDF en mode headless).
#
# Usage : ./pdf-src/generate-cgu-nova-cloud.sh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="$ROOT_DIR/pdf-src"
OUT_DIR="$ROOT_DIR/static/cgu"
WORK_DIR="$ROOT_DIR/.pdf-build"

command -v chromium >/dev/null 2>&1 || {
  echo "Erreur : chromium est requis pour générer le PDF." >&2
  exit 1
}

mkdir -p "$OUT_DIR" "$WORK_DIR"
trap 'rm -rf "$WORK_DIR"' EXIT

node "$SRC_DIR/build-cgu-nova-cloud.mjs" \
  "$SRC_DIR/cgu-nova-cloud.md" \
  "$WORK_DIR/cgu-nova-cloud.html"

chromium \
  --headless \
  --no-sandbox \
  --disable-gpu \
  --no-pdf-header-footer \
  --print-to-pdf="$OUT_DIR/nova-cloud-cgu.pdf" \
  "file://$WORK_DIR/cgu-nova-cloud.html"

echo "PDF généré : $OUT_DIR/nova-cloud-cgu.pdf"