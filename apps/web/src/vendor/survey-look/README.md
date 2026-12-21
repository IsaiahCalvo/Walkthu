# Survey's suite colour and motion file

`suite-tokens.css` is a byte-for-byte copy of Survey's
`src/styles/suite-tokens.css` (KAL-966). Survey makes it from the colour,
accent and motion tables in `docs/suite/SUITE-RULES.md`; Walkthru, Plot and
Survey all load the same file. `apps/web/src/app/globals.css` points
Walkthru's own names (`--bg-canvas-deep`, `--accent`, `--motion-menu`, …) at
its `--kv-*` values.

Never edit it here. Change SUITE-RULES and the file in Survey, then copy it:

    node scripts/sync-survey-look.mjs ../Survey

The nightly job `.github/workflows/survey-engine-sync.yml` does this every
night and opens a pull request when Survey's file has moved on.
`manifest.json` holds each file's SHA-256; `suite-look-mirror.test.ts`
fails when the copy differs from it.
