// Walkthru shim for Survey's src/featureFlags.js (KAL-953). Survey's page
// engine asks for a few of Survey's flags; in Walkthru each answer is pinned
// here, so the engine behaves the same on every Walkthru build. The engine as
// a whole sits behind Walkthru's own beta flag "survey-page-engine".
// scripts/sync-survey-viewer.mjs --verify-only fails when the engine reads a
// flag that is not in this table. Walkthru's own file, never synced.
export const PINNED_FLAGS = Object.freeze({
  // Single / Double / Cover / Grid from the page-view setting. Walkthru's
  // View card owns that setting; the engine reads Single unless told.
  'page-spreads': true,
  'page-direction-all': true,
  'open-visible-first': true,
  // Survey's suite look (dark greys); Walkthru is dark only.
  'one-look': true,
  // Survey Nightly's Safari-style trackpad bounce; Walkthru's engine is Nightly only.
  'native-bounce': true,
  'zoom-to-area': true,
  // Following another person's view is Survey's (no Walkthru spotlight).
  spotlight: false,
  // Survey's own pen picker reads this; Walkthru keeps the picked pen itself.
  'pen-types': true,
  // Read by the heads and callout rules Walkthru draws with.
  'line-endings': true,
  'word-wrap': true,
  // The Layers panel's "Focus on selected layer", on for everyone in Survey.
  'layer-focus': true,
  // Left / Right and Shift + Up / Down turn the page, on for everyone in Survey.
  'page-turn-keys': true,
  'drawboard-keys': true,
  // Survey's Polylength, dimension line and per-measurement scale.
  'measure-plus': true,
  // The Counter's list of counts, on for everyone in Survey.
  'counter-list': true,
  // The pinned tools dock: Survey mode's own pins stay Survey's; an Image pin
  // works in both.
  'survey-mode-tools': false,
  'insert-image': true,
  // Sign on a phone by its camera, on for everyone in Survey.
  'phone-sign': true,
  // The Library panel's review stamps, on for everyone in Survey.
  'review-stamps': true,
  // The phone drawers (KAL-1064): the eraser's picture, hatches, five line
  // styles, and a polyline's curve. On for everyone in Survey. Walkthru's own
  // flag still decides whether the Hatch and Curve rows are offered
  // (components/viewer/survey-tool-drawer.tsx).
  'eraser-look': true,
  'hatch-fill': true,
  'line-dashes': true,
  'spline-polyline': true,
});

export function isFeatureOn(key) {
  return PINNED_FLAGS[key] === true;
}
