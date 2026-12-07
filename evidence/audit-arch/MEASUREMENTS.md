# Walkthru architecture note (vendor copy of Survey)

Measured 2026-12-07 against Walkthru `master` and Survey `ae1e379ef`.

`apps/web/src/vendor/` holds frozen Survey UI/geometry:

- 36 files, 9,206 lines
- 14 files are **byte-identical** with Survey (`lineGeometry.js`, `lineDragMath.js`, `rotationInputHelpers.js`, `CompactColorPicker.jsx`, `QuickStyleControls.jsx`, `useMenuFocus.js`, `formWidgetPointerTargets.js`, `recentColors.js`, and others listed in `vendor-copy.json`)
- 10 files differ
- 12 files are Walkthru-only typings / extras

AI credit rules are a second copy: `apps/web/src/lib/ai-credit.ts` (95 lines) vs Survey `supabase/functions/_shared/aiCredit.js` (66 lines). Both files say “change both together.”

See `vendor-copy.json`. Full Survey measurements: https://github.com/IsaiahCalvo/Survey/blob/qa-evidence/evidence/audit-arch/MEASUREMENTS.md
