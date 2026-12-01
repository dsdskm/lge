#!/usr/bin/env bash
set -euo pipefail

ARCHIVE="env.zip"
FILES=(".env" ".env.example")

if [[ "${1:-}" == "false" ]]; then
  if [[ ! -f "$ARCHIVE" ]]; then
    echo "error: $ARCHIVE not found" >&2
    exit 1
  fi
  unzip -o "$ARCHIVE" -d .
  echo "extracted to $(pwd) (overwritten): ${FILES[*]}"
else
  for f in "${FILES[@]}"; do
    if [[ ! -f "$f" ]]; then
      echo "error: $f not found" >&2
      exit 1
    fi
  done
  rm -f "$ARCHIVE"
  zip -q "$ARCHIVE" "${FILES[@]}"
  echo "created $(pwd)/$ARCHIVE"
fi
