# Current tool polish review response

Actual Claude Code model: claude-opus-5-5. Effort: medium. Source review used three custom Opus adversaries (gesturecritic, editorcritic, brushcritic). Lead then ran an independent browser review. Reviews were read-only; root applied the fixes.

## Fixed

- Select focuses the canvas before ink/object gestures; Delete and Undo work after focus elsewhere.
- Lists is within Text; list choice row has no persistent B/I/U/S.
- Rich formatting saves the native range, supports element anchors from Meta+A, reflects its heading, and uses one Undo per change.
- Removed the vertical top-left grip and added a plain floating More button.
- Added zoom-scaled drawing footprint/crosshair and Survey eraser ring. Real live freehand path and shape geometry appear during placement.
- Large trackpad zoom deltas now cap the scale factor per event.
- Newly placed tables and fresh lists are blank; sample content remains only in the initial demo.
- Returning to Select from table editing reveals its resize controls; tool changes clear the double-tap candidate.
- Very narrow initial Shape chooser has a swipe cue. It can scroll before selection; compact chosen state fits one row.

## Review checks resolved by fresh root tests

The first live reviewer queried the floating format/cursor/More within the frame; those nodes live on body. Root used the actual selectors and verified Bold/Heading effects, Delete/Undo, cursor50/100/200 and More. Whole eraser mode uses entire, not whole. Partial erase uses SVG masks, not splitting paths. On macOS Home scrolls; root used Meta+ArrowLeft to verify Backspace outdent. The visible Table subbar supplies append-row/append-column; legacy hidden buttons are not the current UI. Table remains the active group while a newly placed cell is edited; no automatic Select reversion was promised.

## Scope and limits

Tests cover pointer and keyboard flows in bundled headless Chromium at widths320/375/390/740/1200. Width presets may hide in the Draw content container at <=285px, while every width stays in the dropdown. Selected text toolbar floats above text as requested and can cover nearby text while shown. Physical iPhone keyboard, Safari, Pencil and heavy long-session performance remain untested. Native keyboard accessory positioning was added using visualViewport but only the mock keyboard was exercised here. BlockSuite is a separate lab; this study is not the production app integration. App verify cannot run with missing Vitest.
