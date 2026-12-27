# Survey's suite files: colours, motion, sizes and icons

`suiteIcons.js` is a byte-for-byte copy of Survey's `src/utils/suiteIcons.js`
(KAL-1023), which Survey makes from its `src/Icons.jsx`. Draw a shared icon with
`components/ui/suite-icon.tsx`; the tool glyphs in
`public/survey-icons/tools/` are written from the same file.

`suite-tokens.css` is a byte-for-byte copy of Survey's
`src/styles/suite-tokens.css` (KAL-966). Survey makes it from the colour,
accent, motion and size tables in `docs/suite/SUITE-RULES.md`; Walkthru, Plot and
Survey all load the same file. `apps/web/src/app/globals.css` points
Walkthru's own names (`--bg-canvas-deep`, `--accent`, `--motion-menu`, …) at
its `--kv-*` values.

Never edit it here. Change SUITE-RULES and the file in Survey, then copy it:

    node scripts/sync-survey-look.mjs ../Survey

The nightly job `.github/workflows/survey-engine-sync.yml` does this every
night and opens a pull request when Survey's files have moved on.
`manifest.json` holds each file's SHA-256; `suite-look-mirror.test.ts`
fails when the copy differs from it.
