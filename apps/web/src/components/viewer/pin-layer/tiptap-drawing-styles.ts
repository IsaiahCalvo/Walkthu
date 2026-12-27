// ============================================================================
// Phase 03.5-07 (D-13, D-16b, D-17) — Drawing canvas NodeView class fragments.
//
// Visual surface tokens use the existing var(--surface-section) /
// var(--divider-on-surface-quiet) pair (no token retune in this plan; the
// dark-gray retune is deferred per feedback_dark_gray_ui.md and PLAN-CHECK §10).
//
// The NodeView wraps a <canvas> in a section card so the toolrow + canvas read
// as a single block in the editor flow. `touch-action: none` on the canvas is
// mandatory so a stylus / touch drag draws instead of scrolling the page.
// ============================================================================

export const DRAWING_WRAPPER_CLASS =
  "drawing-canvas-wrapper my-2 block rounded-md border border-[var(--divider-on-surface-quiet)] bg-[var(--surface-section)] p-1.5";

export const DRAWING_TOOLROW_CLASS =
  "toolrow flex items-center gap-1.5 pb-1.5";

// Tool button — pen / highlighter / eraser. Active state mirrors the toolbar
// active style so the visual language is consistent across the editor.
export const DRAWING_TOOL_BTN_CLASS =
  "flex h-6 w-6 items-center justify-center rounded text-[11px] font-semibold text-[var(--text-on-surface-muted)] transition-colors hover:bg-[var(--surface-hover-strong)]";

export const DRAWING_TOOL_BTN_ACTIVE_CLASS =
  "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent)]!";

// Native <input type="color"> + <input type="range"> get a small consistent
// box. Per CONTEXT "Discretion": native pickers chosen over a custom swatch
// grid — simpler, accessible, no third-party dep.
export const DRAWING_COLOR_INPUT_CLASS =
  "h-5 w-5 cursor-pointer rounded border border-[var(--divider-on-surface-quiet)]";

export const DRAWING_OPACITY_INPUT_CLASS = "h-1 w-20 cursor-pointer accent-[var(--accent)]";

// The <canvas> itself. White background so pen strokes read clearly.
// `touch-action: none` is required for stylus/touch input (Pitfall ref).
// `cursor: crosshair` reads as "drawing surface" — matches Notion's drawing
// blocks, Excalidraw, etc.
export const DRAWING_CANVAS_CLASS =
  "block h-auto max-w-full bg-white border border-[var(--divider-on-surface-quiet)] cursor-crosshair touch-none";
