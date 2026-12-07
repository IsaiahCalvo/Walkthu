# Watch window 4, cycle 3 — lucide barrel vs 30 icons (#804)

`origin/master` still `e2712a0f` (#732). Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` latest CANCELED is still watch-31 `bf80d794`; watch-32 `9a24c699` is not in that list yet. Nothing in #759–#868 to close.

## Lucide (phone)

Named imports from `lucide-react-native` in **8** files. Unique icons still **30** (same list as after #732). Metro has **no** lucide alias (`apps/mobile/metro.config.js` only pins `react` / `react-native` / `scheduler`).

| What | Bytes |
| --- | ---: |
| Package barrel `dist/esm/lucide-react-native.mjs` | **279,178** (2,359 re-exports) |
| Same barrel CJS | **435,941** |
| All 2,359 `dist/esm/icons/*.mjs` | **1,460,073** (median 589 B) |
| The **30** icons actually imported | **15,535** |

If Metro follows the ESM `export { default as X } from './icons/x.mjs'` edges, the phone should keep ~15 KiB of icons. If it still walks the barrel, that is **~1,426 KiB** of unused icon modules plus **273 KiB** of re-export glue. There is no Hermes dump in this checkout to prove which path shipped. Cheap fix stays: map `lucide-react-native` to per-icon files, or import `lucide-react-native/dist/esm/icons/<name>.mjs`.

## Geist (phone)

`App.tsx` on master loads **6** TTFs via `@expo-google-fonts/*` path imports:

| File | Bytes |
| --- | ---: |
| Geist 400 / 500 / 600 / **700Bold** | 90,768 / 90,832 / 90,896 / **90,852** |
| Geist Mono 400 / 500 | 101,464 / 101,552 |
| **Used total** | **566,364** (~553 KiB) |

`Geist_700Bold` is **used**: `fonts.bold` on Home titles (`theme.ts` screenTitle/title, dashboard/project/template rows, `home.tsx` header). Do not drop it. Unused weights stay in `node_modules` only (3.5 MiB for the whole family); Metro should not ship them.

Do not close #804. Top-15 row 8: lucide saving is **1,460 KiB → 15 KiB** of icon modules if the barrel is not shaken; 700Bold is not a font win.

Raw: `watch-33-lucide.json`.
