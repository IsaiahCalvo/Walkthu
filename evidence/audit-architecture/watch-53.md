# Watch window 6 cycle 9 — #775 Google Fonts and #821 Storage RLS

`origin/master` still **`29e3048e`**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). `qa-evidence` Nightly **BLOCKED**. Live Pages `app-B0Zvs1pa.js`. No live sign-in. No product PR.

Nothing in #759–#891 to close this tick:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` still **4,626,775 B**
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): `/manifest.webmanifest` **473 B**, Function TTFB **280 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) / [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853) / [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): unchanged from earlier watches

60-min heap still running (idle **1952 s** / ~32.5 min): heap **9.41 MB**, DOM **958**, listeners **811**, documents **12**, network **51**. Same plateau as t8. Harvest ~04:28 UTC.

## #775 Google Fonts

Live Home HTML still has render-blocking Geist CSS from `fonts.googleapis.com` (plus two preconnects). Chrome mobile UA, 2026-12-10:

| Asset | Bytes |
| --- | ---: |
| `css2` stylesheet | **11,740** (`private, max-age=86400`) |
| `@font-face` rules | **32** |
| unique woff2 | **11** / **146,464 B** |
| Geist latin woff2 | **29,288** |
| Geist Mono latin woff2 | **23,108** |
| **English Home** | **64,136 B / 3 GETs** (CSS + 2 latin) |
| CSS TTFB (this VM) | **51 ms** |

`display=swap` does not stop the CSS from blocking. Not self-hosted. Do **not** close.

## #821 Storage RLS

`private.current_user_can_read_walkthrough_storage_object` on `origin/master` still **7 `EXISTS`**: `floor_assets`, `media_assets`, `audio_recordings`, `transcripts`, `tts_assets`, `movement_paths`, `node_types`. Last `CREATE OR REPLACE` is still `20260714060852_kal_187_canonical_org_walkthrough_access.sql`.

Indexes with `storage_path` exact matches: `transcripts_storage_path_exact_idx`, `movement_paths_storage_path_exact_idx`, `node_types_icon_storage_path_exact_idx`. **No** `CREATE INDEX` on `media_assets(storage_path)` or `floor_assets(storage_path)` in any later migration.

Photos (the bulk of signed paths) still seq-scan `media_assets` per name unless the host caches the plan. Pair with #813 / #762. Do **not** close.

Raw: `watch-53-followons.json`.
