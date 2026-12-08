#!/usr/bin/env bash
# Fetches fiber-claim-cell, which this project depends on, at a pinned commit.
# It is not an npm package (its code lives in lsp/ and app/), so it is cloned
# into vendor/ (not committed) and its two packages are installed in place.
set -euo pipefail

REPO="https://github.com/Akane-CN/fiber-claim-cell"
REV="55e6f5a895476e71cbf0c577565d1c143efc44c3"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/vendor/fiber-claim-cell"

if [ "$(git -C "$DIR" rev-parse HEAD 2>/dev/null || true)" != "$REV" ]; then
  rm -rf "$DIR"
  mkdir -p "$ROOT/vendor"
  git clone --quiet "$REPO" "$DIR"
  git -C "$DIR" checkout --quiet "$REV"
fi
(cd "$DIR/lsp" && npm ci --no-audit --no-fund --loglevel=error)
(cd "$DIR/app" && npm ci --no-audit --no-fund --loglevel=error)
echo "fiber-claim-cell ${REV:0:7} ready in vendor/fiber-claim-cell"
