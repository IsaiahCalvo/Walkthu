#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo 'Install Node.js 22.13+ or 24 on this computer, then run this script again.'
  exit 1
fi
npm ci --no-audit --no-fund
echo 'Use the same Expo account here and in Expo Go on your iPhone.'
expo_account="$(npx expo whoami 2>/dev/null || true)"
if [ -z "$expo_account" ] || [ "$expo_account" = 'Not logged in' ]; then
  npx expo login
fi
npm start
