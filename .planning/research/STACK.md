# Stack Research

**Domain:** Mobile-first walkthrough capture (web companion + offline-first React Native field app, native PDF on both, continuous master audio, node-based spatial annotations, Supabase backend).
**Researched:** 2026-04-25
**Scope:** NEW work for this milestone only (web viewer rebuild, native PDF on both platforms, mobile canvas pan/zoom + tap-to-place, drawing primitives, sync-engine upgrades, HEIC support). Phase 1 stack already chosen and shipped — see `.planning/codebase/STACK.md`.
**Confidence:** HIGH for web PDF, HIGH for drawing primitives, HIGH for audio (verified on official Expo SDK 55 docs), MEDIUM for React Native PDF (live ecosystem caveats), HIGH for coordinate system, HIGH for HEIC, HIGH for uploads.

---

## Recommended Stack

### Core Technologies (NEW for this milestone)

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| **react-pdf** | `10.1.0` (latest 10.x) | Render PDFs page-by-page on the web viewer | Wrapper around `pdfjs-dist`. Already de-facto standard in the React ecosystem. v10 supports React 19. Renders each page as its own canvas + text layer + annotation layer that we can sit our pin overlay on top of. Works with Next.js 16 (with caveats — see Pitfalls). |
| **pdfjs-dist** | `5.6.205` (peer of react-pdf 10) | Underlying PDF.js engine | Pinned by `react-pdf`. Don't install it separately; let `react-pdf` bring it in to avoid worker version mismatch (see "Worker version mismatch" pitfall in PITFALLS.md). |
| **react-native-pdf** | `7.0.4` (released 2026-03-19) | Render PDFs on mobile | The 7.x line is the new architecture (Fabric) rebuild. 7.0.4 fixes the iOS scrollTop-on-initial-render bug and Android `IllegalStateException: Already closed` crash that plagued earlier 7.x. Required because Expo SDK 55 forces new architecture. **Must install via `@config-plugins/react-native-pdf` 13.0.0 — it cannot run in Expo Go.** |
| **react-native-blob-util** | `0.24.7` | Required peer dep of `react-native-pdf` | File / blob bridge for native PDF I/O. Install alongside via `@config-plugins/react-native-blob-util` 13.0.0. |
| **perfect-freehand** | `1.2.3` | Pen + highlighter strokes | Best-in-class freehand stroke math (pressure, taper, smoothing). Output is platform-agnostic point arrays → render to SVG path on web, to Skia path on RN. Storing the points (not a rasterized bitmap) keeps strokes crisp at any zoom and easy to migrate to a future stylus/Apple Pencil flow. |
| **react-konva** + **konva** | `19.2.3` / `10.2.5` | Pin layer + drawing layer compositing on web | Declarative React bindings over a single `<canvas>`. Lets us put nodes (draggable circles + labels), strokes, and selection handles on one Stage that rides on top of the PDF page surface. Avoids manually re-implementing hit-testing, drag, and z-ordering. |
| **expo-audio** | `55.0.14` (already installed) | Continuous master audio recording with background support | SDK 55 ships `enableBackgroundRecording` config-plugin flag plus `allowsBackgroundRecording: true` runtime mode. `expo-av` is **removed** in SDK 55 — `expo-audio` is the only supported path. |
| **react-native-gesture-handler** | `2.31.1` (already in Expo SDK 55) | Pinch + pan + tap on the mobile canvas | The new Gesture API (`Gesture.Pan()`, `Gesture.Pinch()`, `Gesture.Race()`) composes cleanly so a tap drops a pin, a pinch zooms the canvas, and a long-press on a pin starts dragging — all without conflicts. SDK 55 ships compatible version. |
| **react-native-reanimated** | `4.3.0` (already in Expo SDK 55) | 60fps shared values driving canvas zoom/pan | Reanimated 4 keeps the transform on the UI thread so pan/zoom of a multi-MB PDF page doesn't stutter through the JS bridge. Already part of Expo's gesture stack. |
| **tus-js-client** | `4.3.1` (already installed) | Resumable file uploads from web AND mobile to Supabase Storage | Already in `apps/mobile`. Supabase Storage natively speaks TUS. We need it on web too for video/photo/audio uploads with progress + resumability. Cross-session resumability is supported in browsers; mobile is single-session only (`tus.canStoreURLs === false` in RN). |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| **`@config-plugins/react-native-pdf`** | `13.0.0` | Expo prebuild plugin for `react-native-pdf` | Required. Without it, `expo prebuild` won't add the iOS Podfile / Android Gradle entries that `react-native-pdf` needs. Pair with `@config-plugins/react-native-blob-util@13.0.0`. |
| **`heic2any`** | `0.0.4` | Decode HEIC → JPEG/PNG in the browser | iPhone uploads. Chrome (since v130, Oct 2024), Firefox, and pre-17 Safari **do not** decode HEIC natively. Lazy-load it (the WASM decoder is ~500KB-2.7MB) only when the user actually picks a HEIC file — `await import('heic2any')` inside the upload handler. |
| **`expo-image-manipulator`** | `55.0.15` | Compress / re-encode HEIC on the mobile side at capture time | Capture the photo via `expo-camera` (already installed), then run it through `manipulateAsync({ format: 'jpeg', compress: 0.85 })`. Keeps the original on disk if you want lossless backup, but uploads JPEG so the web viewer doesn't need a HEIC decoder for mobile-captured shots. |
| **`expo-image`** | `55.0.9` | Cached image rendering on RN | Better than `<Image>` for the floor surface — handles disk caching automatically (which we need offline) and supports HEIC on iOS. Use as the underlying renderer for image-based "floors" on mobile. |
| **`@supabase/storage-js`** progress events | (transitively via `@supabase/supabase-js@2.104.1`) | Standard upload with `onUploadProgress` for small files (<6MB) | Use for tiny files (notes JSON, single thumbnail). Use TUS for everything else (>6MB chunk size on Supabase Storage means TUS is the only way to get real progress on big files anyway). |

### Drawing primitives — opinionated decision

Three reasonable options were considered for pen + highlighter:

1. **Plain HTML5 Canvas** — fast, zero deps. Wrong choice here because we'd reimplement hit-testing for "which stroke did the user tap?" and z-order with the pin layer.
2. **Fabric.js (`fabric@7.3.1`)** — feature-rich (object model, free-draw brush, eraser baked in). Wrong choice because it's heavier than we need and its object model fights `react-pdf`'s page-per-canvas layout.
3. **react-konva + perfect-freehand (RECOMMENDED)** — perfect-freehand generates the stroke geometry, Konva places it as a `Line` (or `Path`) on the same Stage where the pins live. One coordinate system, one event surface, two visual layers (pins + strokes) per floor. This is the path with the best DX/performance tradeoff for a small team.

On mobile, we use **react-native-skia** (already a peer of Reanimated 4) + perfect-freehand for the same reason. Skia paints to GPU and Reanimated drives the transform on the UI thread.

### Coordinate system — opinionated decision

**Use page-percentage coordinates: `{ pageIndex: number, xPct: 0..1, yPct: 0..1 }`.**

Rationale:
- Survives PDF page rotations, image resamples, and zoom.
- Identical math on web and mobile — no PDF-points → CSS-pixels conversion logic to ship and maintain.
- Sync engine ships a tiny number per pin, not viewport-dependent pixel coords that go wrong the first time someone opens the walkthrough on a different screen.
- Industry-precedent: Nutrient SDK exposes a normalized space for exactly this reason; the same shape is used by the major commercial PDF SDKs (PSPDFKit, Apryse) for cross-device sync.

Render path on each device:
```
{ pageIndex, xPct, yPct } × current page CSS box → screen pixels (web)
{ pageIndex, xPct, yPct } × current page Skia size → canvas pixels (mobile)
```

Do **not** use raw PDF points (origin-bottom-left, unit = 1/72in) — they require knowing CropBox/MediaBox/rotation and pdf.js exposes these inconsistently across versions. Do **not** use raw pixel coordinates — they desync the moment a different device renders at a different DPR.

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Next.js Turbopack worker workaround | Worker resolution for `pdfjs-dist` under Turbopack | Either pin the worker via CDN (`pdfjs.GlobalWorkerOptions.workerSrc = \`//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs\``) **or** copy the worker file into `public/` at build time and reference it as `/pdf.worker.min.mjs`. The `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)` form **is broken** under Turbopack — see issue #1856 / #66839. |
| Expo dev client (custom) | Required to run `react-native-pdf` | `npx expo prebuild` + `npx expo run:ios` / `run:android`. Mobile devs cannot use Expo Go starting this milestone. Document this in the README. |

## Installation

```bash
# === Web (apps/web) ===
npm install react-pdf@^10.1.0 react-konva@^19.2.3 konva@^10.2.5 perfect-freehand@^1.2.3 heic2any@^0.0.4 -w @walkthrough/web
# tus-js-client is already installed at the root — share it via the workspace,
# or install in the web workspace if shared imports won't work in the browser bundle:
npm install tus-js-client@^4.3.1 -w @walkthrough/web

# === Mobile (apps/mobile) ===
npx expo install react-native-pdf react-native-blob-util \
  @config-plugins/react-native-pdf @config-plugins/react-native-blob-util \
  @shopify/react-native-skia expo-image expo-image-manipulator
# react-native-gesture-handler, react-native-reanimated, expo-audio
# are already installed via the SDK 55 baseline.

# === No dev-deps changes needed ===
# perfect-freehand types are bundled. react-pdf types are bundled.
```

After installing the mobile config plugins, register them in `apps/mobile/app.json`:

```json
{
  "expo": {
    "plugins": [
      "@config-plugins/react-native-blob-util",
      "@config-plugins/react-native-pdf",
      ["expo-audio", {
        "microphonePermission": "Allow Walkthrough to record audio during a walk.",
        "enableBackgroundRecording": true
      }]
    ]
  }
}
```

Then `npx expo prebuild --clean` and rebuild the dev client.

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| **react-pdf 10** | `react-pdf-viewer` (`@react-pdf-viewer/core`) | Use only if we wanted the chrome (toolbar, search, thumbnails) out of the box. We're building our own toolbar / left rail / zoom UI, so the higher-level wrapper would just be in the way. |
| **react-pdf 10** | Raw `pdfjs-dist` | Use only if we needed something `react-pdf` doesn't expose (e.g. custom rendering pipeline). For a continuous-scroll viewer with pin overlays, `react-pdf`'s `<Page>` is the right abstraction. |
| **react-native-pdf** | `rn-pdf-reader-js` (PDF.js in a WebView) | Use only if Expo Go compatibility were mandatory. We've already accepted custom dev clients as part of this milestone, so we get faster, native rendering instead of WebView overhead. |
| **react-native-pdf** | Nutrient SDK / PSPDFKit RN | Use only if commercial PDF features (form fill, digital signatures, OCR) become required. Adds licensing cost; overkill for "show a floor plan with pins on it". |
| **react-konva + perfect-freehand (web)** | Fabric.js | Use only if we wanted built-in eraser, text-on-canvas editing, or selection box for free. We'll roll our own simple selection because Fabric's object model conflicts with our pin model. |
| **page-percentage coords** | PDF points (raw bottom-left origin) | Use only if exporting back to a PDF with embedded annotations were required. Out of scope this milestone. |
| **page-percentage coords** | Pixel coords | Don't use — see "What NOT to Use". |
| **tus-js-client** | Uppy with TUS plugin | Use if we wanted Uppy's drag-and-drop dashboard UI for free. We're building the upload UI ourselves; Uppy adds a chunky dashboard component we don't need. |
| **tus-js-client** | Standard Supabase upload + `onUploadProgress` | Use for files <6MB. Supabase 6MB chunk threshold means resumable uploads are only worth it for big files (video, audio, multi-MB PDFs). Use the simpler API for small notes/JSON. |
| **heic2any** | `libheif-js` (WASM bindings directly) | Use if `heic2any` proves too memory-hungry on phones browsing the web app. `libheif-js` is the underlying WASM, so you can manage the worker pool yourself. Higher complexity; defer until profiling shows it's needed. |
| **expo-audio** | `expo-audio-studio` (community) | Use only if we needed real-time amplitude/FFT visualization or VAD. Out of scope. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| **`expo-av`** | Removed from Expo Go in SDK 55. No longer receiving patches. Background recording API is in `expo-audio` now. | `expo-audio` 55.0.14. |
| **`react-native-pdf` 6.x** | Does not work with the new architecture (Fabric). Renders blank-white on iOS in RN 0.76+. SDK 55 forces new arch on. | `react-native-pdf` **7.0.4 or later** with the `@config-plugins/react-native-pdf@13.0.0` Expo plugin. |
| **`new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)`** under **Turbopack** | Breaks at runtime — Turbopack doesn't resolve the asset URL the way Webpack does. See react-pdf #1856 and Next.js #66839. | Either pin the worker via the unpkg CDN form (`workerSrc = ‘//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs’`) or copy the worker into `apps/web/public/` and reference `/pdf.worker.min.mjs` directly. |
| **Pixel coordinates for pin storage** | Desync across devices, screen sizes, and zoom levels the moment two devices render the floor at different DPRs. | Page-percentage `{pageIndex, xPct, yPct}`. |
| **Rasterizing PDFs on the server before delivery** | The original spec almost went this way; the user explicitly pushed back. Adds a server-side pipeline to maintain, makes pins fuzzy at zoom, and doesn't actually fix anything. | Native PDF rendering on both platforms (this milestone's whole premise). |
| **`fabric@7.x`** for free-draw | Heavier than we need; its object model fights the per-page canvas layout from `react-pdf`. | `react-konva` + `perfect-freehand`. |
| **Plain HTML canvas (raw 2D ctx) for pins** | We'd hand-roll hit-testing, drag handles, label positioning, and z-ordering against the drawing layer. | `react-konva` Stage with separate Layers for pins and strokes. |
| **`heic-convert`** in the browser | Main-thread-only — blocks the UI for 1-3 seconds per HEIC. | `heic2any` (uses Web Workers), lazy-loaded only when a HEIC is dropped. |
| **In-tree `apps/web/public/pdf.worker.*` checked into git** without a build step that re-syncs it | Worker version drifts behind `pdfjs-dist` after a dependency bump → cryptic "API version X does not match Worker version Y" runtime error. See react-pdf #1873. | Either CDN-pin via `pdfjs.version` or use a postinstall script that copies the worker out of `node_modules` into `public/` so the version always matches. |
| **`react-native-fs`** to back the new mobile capture pipeline | Not Expo-friendly; needs ejection on managed flows. | Stick with `expo-file-system` (already installed). |

## Stack Patterns by Variant

**If the user uploads a PDF:**
- Web: `<Document file=...>` → one `<Page pageNumber={i}>` per page in a vertically scrolled container; each Page wrapped in a positioned div with a `<Konva.Stage>` overlay sized to the rendered page CSS box.
- Mobile: `<Pdf source={uri}>` with `fitPolicy={0}` (fit width) and the floor switcher bound to `setPage()` via the ref.

**If the user uploads a single image (PNG / JPG):**
- Web: render `<img>` directly inside a positioned wrapper; same Konva overlay sits on top.
- Mobile: render `<Image>` from `expo-image`; same Skia + Reanimated transform stack as the PDF case.

**If the user uploads a HEIC:**
- Web: detect by extension/MIME at the drop zone, lazy-import `heic2any`, convert to JPEG blob client-side, then upload the JPEG (and discard the HEIC, or upload both if originals-as-source-of-truth needs to hold for HEIC too).
- Mobile: `expo-camera` already returns iOS captures in a format `expo-image` can render. If a user *picks* a HEIC from the photo library on iOS, run it through `expo-image-manipulator` to JPEG before upload so the web viewer can display it without the WASM decoder.

**If a recording is in progress when the user backgrounds the app:**
- iOS: works as long as `audio` is in `UIBackgroundModes` (handled by the `expo-audio` plugin's `enableBackgroundRecording: true`).
- Android: a foreground service notification ("Recording audio" + Stop button) appears automatically. Cannot be dismissed while recording. This is OS-mandated, not avoidable — surface it in the UX copy.

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| `react-pdf@10.1.0` | `react@19.x`, `pdfjs-dist@5.6.x` | The pdfjs-dist version is pinned by react-pdf. Don't override. |
| `react-pdf@10.x` | Next.js 16 + Turbopack | Works **with caveats** (worker resolution, see "What NOT to Use"). Webpack mode works out of the box. |
| `react-native-pdf@7.0.4` | RN 0.76+ (new arch), Expo SDK 54+ | The 7.x line is the new-arch rebuild. Do not downgrade to 6.x. |
| `@config-plugins/react-native-pdf@13.0.0` | `react-native-pdf@7.x` | Major versions track each other. |
| `perfect-freehand@1.2.3` | Any React, any RN, plain JS | Pure-math library, no platform dependency. |
| `react-konva@19.2.3` + `konva@10.2.5` | React 19, RN ❌ (web only) | Konva is HTML5 Canvas, not RN. Don't try to share components — use Skia on mobile. |
| `expo-audio@55.0.14` | Expo SDK 55 only | Background recording requires SDK 55+. |
| `tus-js-client@4.3.1` | Browsers, Node, RN | Cross-session resume only works in browsers (`tus.canStoreURLs` is false in RN). Plan for mobile uploads to restart on app kill. |
| `react-native-reanimated@4.3.0` | Expo SDK 55 baseline | Required for the canvas transform. Do not downgrade. |

## Sources

- `/wojtekmaj/react-pdf` (Context7) — v10 Document/Page setup, worker config, annotation layer hooks. **HIGH confidence.**
- `/wonday/react-native-pdf` (Context7) — props (scale, fitPolicy, page, source), callbacks (onLoadComplete, onPageSingleTap, onScaleChanged). **HIGH confidence.**
- `/websites/expo_dev_versions_sdk` (Context7) — `setAudioModeAsync({allowsBackgroundRecording})`, app config plugin properties, iOS vs Android background behavior. **HIGH confidence.**
- `/steveruizok/perfect-freehand` (Context7) — getStroke options, SVG path render, Canvas Path2D render. **HIGH confidence.**
- `/konvajs/react-konva` (Context7) — declarative Stage/Layer/shapes; suitable for the pin + drawing layer. **HIGH confidence.**
- `/tus/tus-js-client` (Context7) — RN upload pattern, chunkSize guidance, cross-session limitations. **HIGH confidence.**
- npm registry — verified versions on 2026-04-25 for: react-pdf 10.1.0, pdfjs-dist 5.6.205, react-native-pdf 7.0.4 (released 2026-03-19), perfect-freehand 1.2.3, react-konva 19.2.3, konva 10.2.5, tus-js-client 4.3.1, heic2any 0.0.4, react-native-blob-util 0.24.7, @config-plugins/react-native-pdf 13.0.0, react-native-reanimated 4.3.0, react-native-gesture-handler 2.31.1, expo-image-manipulator 55.0.15, expo-image 55.0.9, fabric 7.3.1. **HIGH confidence.**
- [Expo SDK 55 Changelog](https://expo.dev/changelog/sdk-55) — confirmed expo-av removal, new architecture mandatory in SDK 55. **HIGH confidence.**
- [Expo audio docs — background recording](https://docs.expo.dev/versions/latest/sdk/audio) — `enableBackgroundRecording`, foreground-service notification on Android, UIBackgroundModes audio on iOS. **HIGH confidence.**
- [Nutrient: opening a PDF in React Native](https://www.nutrient.io/blog/opening-a-pdf-in-react-native/) — confirms `react-native-pdf` requires custom dev client and the config plugins. **MEDIUM confidence** (vendor blog, but consistent with Expo docs).
- [Nutrient: coordinate spaces](https://www.nutrient.io/guides/ios/faq/coordinate-spaces/) — normalized coordinate-space precedent for cross-device PDF annotation sync. **HIGH confidence.**
- [react-pdf issue #1856 — Turbopack worker error](https://github.com/wojtekmaj/react-pdf/issues/1856) and [Next.js issue #66839](https://github.com/vercel/next.js/issues/66839) — confirms the Turbopack worker resolution bug and informs our workaround. **HIGH confidence.**
- [react-pdf issue #1873 — worker / API version mismatch](https://github.com/wojtekmaj/react-pdf/issues/1873) — informs our recommendation to never hard-pin a `public/pdf.worker.*` without sync. **MEDIUM confidence** (community-reported, reproducible).
- [Supabase resumable uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads) — Supabase Storage speaks TUS natively; 6MB chunk size; tus-js-client is the canonical client. **HIGH confidence.**
- [Supabase storage upload progress](https://supabase.com/docs/reference/javascript/storage-from-upload) — `onUploadProgress({loaded, total})` for standard (small) uploads. **HIGH confidence.**
- [Handling HEIC on the web — Upside Lab](https://upsidelab.io/blog/handling-heic-on-the-web) and [caniuse: HEIF](https://caniuse.com/heif) — Safari natively decodes HEIC; Chrome 130+ has partial OS-dependent support; Firefox does not. WASM client-side decode is the only reliable cross-browser path. **HIGH confidence.**
- [react-native-pdf issue #942 — new architecture blank view](https://github.com/wonday/react-native-pdf/issues/942) — informs the "do not use 6.x" guidance. **HIGH confidence.**

---
*Stack research for: mobile-first walkthrough capture (web + RN, native PDF, continuous audio, Supabase backend) — milestone 2 NEW work*
*Researched: 2026-04-25*
