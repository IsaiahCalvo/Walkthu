#!/usr/bin/env bash
REQUIRED_MARKERS=(
  'data-testid="dropzone"'
  'data-testid="upload-progress-bar"'
  'data-testid="upload-error-banner"'
  'data-testid="upload-progress-overlay"'
  'data-testid="home-tab-content"'
  'data-testid="walkthrough-tab"'
  'data-testid="walkthrough-tab-close"'
  'data-testid="active-tab"'
  'data-testid="floor-rail"'
  'data-testid="floor-rail-row"'
  'data-testid="viewer-toolbar"'
  'data-testid="zoom-controls"'
  'data-testid="zoom-percent"'
  'data-testid="walkthrough-viewer"'
  'data-testid="pdf-renderer"'
  'data-testid="image-renderer"'
  'data-testid="heic-renderer"'
  'data-testid="logout-button"'
  'data-testid="shared-with-banner"'
  'data-testid="walkthrough-card"'
  'data-testid="share-button"'
  'data-testid="rename-input"'
  'data-testid="share-modal"'
  'data-testid="asset-canvas"'
)
MISSING=()
for m in "${REQUIRED_MARKERS[@]}"; do
  if ! grep -rq "$m" apps/web/src --include='*.tsx'; then
    MISSING+=("$m")
  fi
done
if [ ${#MISSING[@]} -eq 0 ]; then
  echo "PASS: all ${#REQUIRED_MARKERS[@]} markers present"
else
  echo "FAIL: ${#MISSING[@]} missing:"
  for m in "${MISSING[@]}"; do echo "  - $m"; done
fi
