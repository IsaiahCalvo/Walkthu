# Pass 4 measurements (Expo, SQL, large-walk timing)

Date: 2026-12-07 (UTC). Product commit: `40c870b8` on `master`.
No live account. Docker / Supabase CLI / Postgres were not on this VM.
SQL ran in PGlite (Postgres 16 compatible) with a made-up seed.
Closed GitHub search `repo:IsaiahCalvo/Walkthu is:closed label:audit` and `is:closed [Audit-Arch]`: **0 issues**. Nothing to reopen.

## 1. Expo JS bundle

`npx expo export --platform ios|android --dump-sourcemap` from `apps/mobile`.

| Artifact | Bytes | KiB |
| ---: | ---: | ---: |
| iOS Hermes `.hbc` | 5,878,064 | 5,740 |
| iOS `.hbc` gzip -9 (not used on device) | 1,985,406 | 1,939 |
| Android Hermes `.hbc` | 5,886,052 | 5,748 |
| 5 Geist font files copied into the export | 475,512 | 464 |
| iOS source map | 12,201,254 | 11,915 |
| Metro modules (iOS) | 3,625 | |
| iOS export wall time | 54,703 ms | |
| Android export wall time | 50,282 ms | |

Source map `sourcesContent` (unminified, not bytecode):

| Package | Source bytes |
| --- | ---: |
| react-native | 2,243,805 |
| **lucide-react-native** | **1,598,305** |
| react-native-reanimated | 853,965 |
| app sources | 711,464 |
| react-native-gesture-handler | 447,819 |
| @supabase/auth-js | 419,182 |
| react-native-svg | 276,947 |
| expo | 233,984 |
| All node_modules | 7,963,545 |
| All sources | 8,675,009 |

The app imports **27** named Lucide icons. The package ships **2,358** icon type files. Metro did not tree-shake the barrel.

`App.tsx` waits on `useFonts` for all five faces before leaving the spinner:

- Geist 400, 500, 600
- Geist Mono 400, 500

Mobile plan view filters to the current page (`CaptureScreen.tsx` `pageNodes`) and pans with Reanimated shared values. Web pin layer still mounts a `PinHoverTooltip` (and `useFloating`) for **every** Node.

## 2. Query plans (PGlite, 1,200 Nodes, 3,600 photos)

Seed: 1,200 nodes, 50 pages, 3 photos/node, 1,200 notes. Indexes match the Walkthru naming used by `details.ts`.
Raw JSON: `query-plans.json`.

| Query (mirrors `details.ts`) | Plan | Rows | Exec ms |
| --- | --- | ---: | ---: |
| All nodes, `deleted_at is null`, `order updated_at desc` | Index Scan `nodes_walkthrough_updated_active_idx` | 1,200 | 3.10 |
| One page (`page_index = 0`) | Index Scan + filter (no page index) | 24 | 0.57 |
| All photos | Index Scan `media_assets_walkthrough_captured_active_idx` | 3,600 | 4.61 |
| `limit 1000` (PostgREST `max_rows`) | Limit | 1,000 | 1.65 |
| All notes | Index Scan | 1,200 | 1.03 |

Postgres time is cheap. The cost is the JSON and the client.

Stand-in details payload (unique signed-URL tokens, same shape as `mapMedia`):

| Slice | JSON KiB | gzip-9 KiB |
| --- | ---: | ---: |
| 1,200 nodes | 236 | 8 |
| 3,600 signed photo rows | 2,042 | 807 |
| Combined | 2,278 | 815 |

`supabase/config.toml` sets `max_rows = 1000`. The details client has **no** `.range()` / `.limit()` on nodes, notes, or media. Local API (and hosted Supabase unless the dashboard raised the cap) would return **1,000 nodes and 1,000 photos** and drop **200 nodes + 2,600 photos** with no error.

Hosted `max_rows` was not read (no live sign-in).

## 3. Large-walk interaction timing

Could not open a real 1,000-Node walk: `/try` device walks ship `nodes: []` and placing Nodes needs an account.

Harnesses (Playwright Chromium, videos in this folder):

### DOM pin replica (1,000 pins + 1,000 hidden tooltip hosts, 50 page wrappers)

Matches the host counts in #767, without React.

- Mount: **6.6 ms**
- Pan/zoom CSS transform: **61 fps** (desktop)
- Hosts: **2,050**
- Video: `pin-stress-1000.webm`

### React `useFloating` replica of `PinHoverTooltip` (real `@floating-ui/react`)

1,000 components, each calling `useFloating({ whileElementsMounted: autoUpdate })` even while the tooltip is hidden — same as `pin-hover-tooltip.tsx`.

| Condition | Tooltip commit | Pan FPS after mount |
| --- | ---: | ---: |
| Desktop 1280×800 | 53 ms | 60 |
| Phone 390×844, CPU 4× throttle | **230 ms** | 60 |

Pan of pins that are already in the DOM stays smooth. The hitch is **mounting 1,000 floating-ui instances**. Real viewer also has PDF.js + `stroke-layer.tsx` (6,858 lines), which this harness does not include.

Videos: `pin-react-1000.webm`, `pin-react-1000-cpu4x.webm`.

### Node placement

Optimistic insert is a React state append onto `effectiveNodes`. Re-running the 1,000-tooltip tree is the same commit cost as above (~50 ms desktop, ~230 ms 4× CPU). Mobile only remounts `pageNodes` for the current page (~24 at this seed).

### Photo upload (no network)

`CameraCapture` uses `takePictureAsync({ quality: 0.82 })`. Browser canvas JPEG at that quality:

| Size | Encode ms | Bytes (synthetic, low detail) |
| --- | ---: | ---: |
| 1280×720 | 6 | 36 KiB |
| 1920×1080 | 11 | 43 KiB |
| 4032×3024 (12 MP) | 70 | 101 KiB |

A real camera JPEG at 0.82 is typically 1–4 MiB. Mobile TUS chunk size is **6 MiB** (`SUPABASE_TUS_CHUNK_SIZE_BYTES`), so a photo is one request. Time is the radio, not encode. HEIC still pulls the **507 KiB gzip** decoder on web (#779).

### PDF export

`pdf-lib` 1.17.1 from the repo, empty pages (not a full bake of operators):

| Work | Time |
| --- | ---: |
| 50 empty pages create+save | 45 ms |
| 200 empty pages save | 62 ms |
| 750 circles (annotation cap stand-in) draw | 24 ms |

Product caps: `maxAnnotations = 750`, `maxBakeMs = 15_000`, `maxTotalMs = 30_000`, `maxPages = 400` (`limits.ts`). Real bake parses source PDF operators and can hit the 15 s cap; empty `pdf-lib` work does not.

## Limits of this pass

- No signed-in walk, so no live page-load of the viewer with 1,000 Nodes.
- PGlite, not hosted Supabase. Plans are valid; hosted `max_rows` is unconfirmed.
- Pin videos are harnesses, not the full PDF viewer.
- Expo startup time on a physical phone was not measured (no simulator / device).
