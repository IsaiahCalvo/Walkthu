---
phase: 01-foundations-spikes
plan: 05
type: execute
wave: 3
depends_on: ["01-01-coords-contract", "01-03-expo-prebuild"]
files_modified:
  - apps/mobile/src/features/capture/PdfGestureOverlay.tsx
  - apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx
  - apps/mobile/assets/spike-fixture.pdf
  - .planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md
autonomous: false
requirements: [FND-03]
must_haves:
  truths:
    - "On iPhone 17 Pro Max, a tap on the PDF places a pin within ±2 CSS px of the touch point at default zoom."
    - "On iPhone 17 Pro Max, pinch-to-zoom and pan do NOT fire Gesture.Tap (no extraneous pins)."
    - "On the chosen non-Pixel Android device, all of the above hold within tolerance."
    - "Console / logcat is free of `PinchGestureHandler is deprecated` warnings (proves we use the new Gesture.* API)."
    - "Multi-page PDF page change re-measures pageRect correctly (pin on page 2 lands where tapped on page 2)."
    - "Either Approach A (overlay owns all gestures) or Approach B (overlay owns tap only; pinch/pan fall through to native PDF) is documented as the chosen path with rationale."
    - "If ANY scenario fails, Phase 1 stays open and a REDESIGN-FND-03.md is captured per D-12."
    - "apps/mobile/src/features/capture/CaptureScreen.tsx is UNCHANGED (Phase 1 only adds the overlay file alongside; Phase 4 wires it into the screen)."
  artifacts:
    - path: "apps/mobile/src/features/capture/PdfGestureOverlay.tsx"
      provides: "Production-bound transparent gesture overlay reused by Phase 4 wholesale (per D-13)"
      exports: ["PdfGestureOverlay", "PdfGestureOverlayProps"]
      min_lines: 60
    - path: "apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx"
      provides: "Standalone hardware-test screen mounting the overlay against assets/spike-fixture.pdf"
      contains: "PdfGestureOverlay"
      min_lines: 40
    - path: "apps/mobile/assets/spike-fixture.pdf"
      provides: "Bundled 2-3 page test PDF with visible page-corner markings for the spike"
      min_lines: 0
    - path: ".planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md"
      provides: "Per-device pass/fail matrix matching the 7 acceptance scenarios + Approach A vs B decision + 3-5 screenshot references"
      contains: "Approach"
      min_lines: 30
  key_links:
    - from: "apps/mobile/src/features/capture/PdfGestureOverlay.tsx"
      to: "@walkthrough/shared (toCanonical)"
      via: "import { toCanonical } from '@walkthrough/shared'"
      pattern: "toCanonical"
    - from: "apps/mobile/src/features/capture/PdfGestureOverlay.tsx"
      to: "react-native-pdf <Pdf>"
      via: "JSX child of the same parent View"
      pattern: "<Pdf"
    - from: "apps/mobile/src/features/capture/PdfGestureOverlay.tsx"
      to: "react-native-gesture-handler Gesture.Race"
      via: "Gesture composition"
      pattern: "Gesture\\.Race\\("
    - from: "apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx"
      to: "apps/mobile/assets/spike-fixture.pdf"
      via: "PDF source for the spike screen"
      pattern: "spike-fixture.pdf"
---

<objective>
FND-03: Prove on real iPhone 17 Pro Max + the chosen non-Pixel Android device that a transparent gesture overlay on top of `react-native-pdf` captures pixel-precise tap coordinates and composes pinch + pan via `Gesture.Race()` without drift. Land the overlay code in `apps/mobile/src/features/capture/PdfGestureOverlay.tsx` (the path Phase 4 will wholesale-import — D-13: "spike code is production-bound from day one"), bundle a small spike-fixture PDF, build a sibling spike screen that mounts the overlay against that PDF, and run the 7-scenario hardware checklist on both devices. If ANY scenario fails, capture `REDESIGN-FND-03.md` per D-12 and leave Phase 1 open.

Per RESEARCH.md §"react-native-pdf gesture overlay spike": the spike must explicitly choose between **Approach A** (overlay owns all gestures, drives `<Pdf>` via props) and **Approach B** (overlay owns tap only; pinch/pan fall through to `<Pdf>`'s native handling). Recommendation is to try Approach B first because it preserves smooth GPU-accelerated pinch; document the chosen approach in RESULTS.md.

Purpose: Phase 1 success criterion #2 ("On a real iPhone *and* a real Android phone, the user can tap on a PDF page and see a pin land exactly where their finger touched, and pinch-zoom or pan without accidentally dropping a pin").

Output:
- `apps/mobile/src/features/capture/PdfGestureOverlay.tsx` (production-bound)
- `apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx` (ephemeral spike screen — kept for now, removed in Phase 4)
- `apps/mobile/assets/spike-fixture.pdf` (binary fixture)
- `.planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md` (verdict matrix)
- `.planning/phases/01-foundations-spikes/spike-results/gesture-overlay/*.png` (3-5 screenshots per device)
- IF FAIL: `.planning/phases/01-foundations-spikes/REDESIGN-FND-03.md`

This plan is **`autonomous: false`** because the validation requires a physical iPhone 17 Pro Max and a physical non-Pixel Android device with the user actively performing tap / pinch / pan gestures and reporting per-step pass/fail.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/01-foundations-spikes/01-CONTEXT.md
@.planning/phases/01-foundations-spikes/01-RESEARCH.md
@.planning/phases/01-foundations-spikes/01-PATTERNS.md
@.planning/phases/01-foundations-spikes/01-01-SUMMARY.md
@.planning/phases/01-foundations-spikes/01-03-SUMMARY.md
@.planning/phases/01-foundations-spikes/01-03-DECISIONS.md
@.planning/research/PITFALLS.md
@.planning/codebase/STRUCTURE.md
@.planning/codebase/CONVENTIONS.md
@apps/mobile/src/features/capture/CaptureScreen.tsx
@apps/mobile/src/features/capture/CameraCapture.tsx

<interfaces>
<!-- Types and APIs the overlay imports from. -->

From @walkthrough/shared (Plan 01 added these to the barrel):
```typescript
export type PageRotation = 0 | 90 | 180 | 270;
export type PinCoord = { pageIndex: number; xPct: number; yPct: number };
export type PageRect = { width: number; height: number };
export function toCanonical(input: ToCanonicalInput): PinCoord;
```

From react-native-pdf@7.x (`<Pdf>` component callbacks — confirmed via Context7):
- `onLoadComplete(numberOfPages, filePath, dimensions, tableContents)` — `dimensions` has `{width, height}` of the current page
- `onPageSingleTap(page, x, y)` — RETURNS ONLY `page` (x, y are undefined per RESEARCH.md verification). DO NOT use this — overlay strategy is mandatory.
- `onPageChanged(page, numberOfPages)` — fires when user swipes pages

From react-native-gesture-handler@2.x:
- `Gesture.Tap()` with `.maxDuration(ms).onEnd(event => ...)` — event.x / event.y are CSS-px relative to the GestureDetector
- `Gesture.Pan()` with `.minDistance(px).onStart(callback)`
- `Gesture.Pinch()` with `.onStart(callback)`
- `Gesture.Race(g1, g2, g3)` — first to recognize wins (NOT `Gesture.Simultaneous` — that's the PITFALLS #2 drift bug)
- `<GestureDetector gesture={composed}>` wraps the touch-target view

From CaptureScreen.tsx (analog import conventions — DO NOT EDIT this file in Phase 1):
- Uses `@walkthrough/shared` for shared utilities
- Uses `@/` alias for `apps/mobile/src/`
- Mobile components use PascalCase filenames + named exports
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Bundle a 2-3 page spike-fixture PDF in apps/mobile/assets/</name>
  <files>apps/mobile/assets/spike-fixture.pdf</files>
  <read_first>
    - apps/mobile/ (confirm no existing assets/ folder; if absent, create it)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"Open Questions" #3 (the spike PDF rationale — small, with visible page-corner markings, kept under apps/mobile/assets/)
    - .planning/phases/01-foundations-spikes/01-PATTERNS.md §"apps/mobile/assets/spike-fixture.pdf" (no analog needed — binary asset)
  </read_first>
  <action>
**Step 1 — create the assets directory if it doesn't exist:**
```bash
mkdir -p apps/mobile/assets
```

**Step 2 — provide a 2-3 page test PDF.** The PDF MUST have:
- 2 or 3 pages (so the multi-page navigation scenario is meaningful)
- Visible page-corner markings (so the spike user can target known coordinates and visually confirm pins land precisely)
- A clear visual difference between pages (so swiping is observable)
- Small file size (< 200 KB ideally)

**How to source the PDF (executor picks one):**

Option A — generate locally with a 30-line Node script that uses `pdfkit` (NOT a permanent dep — install temporarily, generate the PDF, uninstall):
```bash
cd apps/mobile
npm install --no-save pdfkit
node -e "
const PDFDocument = require('pdfkit');
const fs = require('fs');
const doc = new PDFDocument({ size: 'A4' });
doc.pipe(fs.createWriteStream('assets/spike-fixture.pdf'));
for (let p = 1; p <= 3; p++) {
  if (p > 1) doc.addPage();
  doc.fontSize(48).text('PAGE ' + p, 50, 50);
  doc.fontSize(14).text('top-left', 20, 20);
  doc.fontSize(14).text('top-right', 480, 20);
  doc.fontSize(14).text('bottom-left', 20, 800);
  doc.fontSize(14).text('bottom-right', 460, 800);
  doc.fontSize(14).text('CENTER', 270, 420);
  // Crosshair grid every 100 pt
  doc.lineWidth(0.5);
  for (let x = 0; x < 600; x += 100) doc.moveTo(x, 0).lineTo(x, 850).stroke();
  for (let y = 0; y < 850; y += 100) doc.moveTo(0, y).lineTo(600, y).stroke();
}
doc.end();
"
```

Option B — manually export a 2-3 page PDF from a graphics tool (e.g. Figma, Acrobat) with similar markings. Save it as `apps/mobile/assets/spike-fixture.pdf`.

Either path works — just verify the resulting file is 2-3 pages and < 200 KB. The PDF is committed to git (it's a test fixture, not user data).

**Step 3 — verify the asset directory and file:**
```bash
ls -la apps/mobile/assets/spike-fixture.pdf
file apps/mobile/assets/spike-fixture.pdf
```

The `file` command should report `PDF document, version <x>`. If pdfkit was installed `--no-save`, no package.json change persists.
  </action>
  <verify>
    <automated>test -f apps/mobile/assets/spike-fixture.pdf && test $(stat -c%s apps/mobile/assets/spike-fixture.pdf 2>/dev/null || stat -f%z apps/mobile/assets/spike-fixture.pdf 2>/dev/null) -gt 1000 && head -c 4 apps/mobile/assets/spike-fixture.pdf | grep -q "%PDF" && echo "OK"</automated>
  </verify>
  <acceptance_criteria>
    - File `apps/mobile/assets/spike-fixture.pdf` exists.
    - File size > 1 KB and < 500 KB.
    - First 4 bytes match the PDF magic number `%PDF`.
    - `apps/mobile/package.json` has not gained a permanent `pdfkit` dependency (verify it's NOT in dependencies or devDependencies if pdfkit was used to generate).
  </acceptance_criteria>
  <done>
    spike-fixture.pdf exists, is a valid PDF, has 2-3 pages with visible page markings, < 500 KB.
  </done>
</task>

<task type="auto">
  <name>Task 2: Implement PdfGestureOverlay.tsx (production-bound, both Approach A and B prepared)</name>
  <files>apps/mobile/src/features/capture/PdfGestureOverlay.tsx</files>
  <read_first>
    - apps/mobile/src/features/capture/CaptureScreen.tsx (analog — import conventions, named exports, PascalCase, @/ aliases)
    - apps/mobile/src/features/capture/CameraCapture.tsx (sibling component pattern — callback-prop shape)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"react-native-pdf gesture overlay spike" (lines ~723-875 — full code skeleton, Approach A vs B explanation)
    - .planning/phases/01-foundations-spikes/01-PATTERNS.md §"apps/mobile/src/features/capture/PdfGestureOverlay.tsx" (lines ~251-313 — analog mapping + naming dichotomy)
    - .planning/research/PITFALLS.md Pitfall 2 (Gesture.Race not Simultaneous; do NOT wrap <Pdf> in ScrollView; new Gesture.* API not legacy *GestureHandler)
    - .planning/codebase/CONVENTIONS.md (mobile components: PascalCase filename, named export, no defaults)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md DO NOT CHANGE (CaptureScreen.tsx is OFF-LIMITS — Plan 05 only ADDS the overlay file alongside; Phase 4 wires it in)
  </read_first>
  <action>
Create `apps/mobile/src/features/capture/PdfGestureOverlay.tsx`. The component supports both Approach A and Approach B via a prop — the spike screen (Task 3) toggles between them so the user can validate both on hardware.

```typescript
// apps/mobile/src/features/capture/PdfGestureOverlay.tsx
// FND-03 production-bound overlay (D-13). Phase 4 imports this directly.
//
// Mandatory constraints (PITFALLS #2):
//   - Compose gestures with Gesture.Race(), NOT Gesture.Simultaneous().
//   - Do NOT wrap <Pdf> in a ScrollView — that steals pinch.
//   - Use the new Gesture.* API (NOT the legacy *GestureHandler components).
//
// react-native-pdf@7.x's onPageSingleTap(page) returns ONLY the page number
// (no x/y) — a transparent gesture overlay is the only viable strategy.

import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Pdf from 'react-native-pdf';
import { toCanonical, type PageRotation, type PinCoord } from '@walkthrough/shared';

export type GestureOverlayMode =
  | 'approach-a'   // overlay owns ALL gestures (tap + pan + pinch); drives <Pdf> via props
  | 'approach-b';  // overlay owns ONLY tap; pinch/pan fall through to <Pdf>'s native handling

export type PdfGestureOverlayProps = {
  source: { uri: string; cache?: boolean };
  pageIndex: number;                                       // 0-based; controlled by parent
  pageRect: { width: number; height: number } | null;     // updated from onLoadComplete
  rotation: PageRotation;
  mode: GestureOverlayMode;                                // spike toggles this; Phase 4 picks the winner
  onTapPlace: (coord: PinCoord) => void;
  // Optional raw-pixel tap callback fired BEFORE the canonical-coord callback.
  // Spike screens use this to render a "Last tap px" debug line for ±2 CSS px
  // accuracy validation (Scenario #1). Production callers typically leave this
  // unset since canonical PinCoord is the persisted contract.
  onTapRaw?: (px: { x: number; y: number }) => void;
  onPanStart?: () => void;
  onPinchStart?: () => void;
  onPageChanged?: (pageIndex: number) => void;
  style?: StyleProp<ViewStyle>;
};

export function PdfGestureOverlay({
  source,
  pageIndex,
  pageRect,
  rotation,
  mode,
  onTapPlace,
  onTapRaw,
  onPanStart,
  onPinchStart,
  onPageChanged,
  style,
}: PdfGestureOverlayProps) {
  const [activePageRect, setActivePageRect] = useState<{ width: number; height: number } | null>(pageRect);

  // Tap — places a pin if it WINS the race (no concurrent pan/pinch)
  const tapGesture = Gesture.Tap()
    .maxDuration(250)
    .onEnd((event) => {
      // Fire raw-pixel callback FIRST so spike screens can display the literal
      // touch px regardless of pageRect availability — used by the FND-03
      // spike's "Last tap px" debug line for ±2 CSS px accuracy validation.
      onTapRaw?.({ x: event.x, y: event.y });
      if (!activePageRect) return;
      const coord = toCanonical({
        pageIndex,
        pxX: event.x,
        pxY: event.y,
        pageRect: activePageRect,
        rotation,
      });
      onTapPlace(coord);
    });

  // Pan and Pinch — only added in Approach A (where overlay owns all gestures).
  // In Approach B, the overlay does NOT compete on pan/pinch so they fall through
  // to <Pdf>'s native handling.
  const panGesture = Gesture.Pan()
    .minDistance(10)
    .onStart(() => onPanStart?.());

  const pinchGesture = Gesture.Pinch()
    .onStart(() => onPinchStart?.());

  // Compose via Race — first to recognize wins (PITFALLS #2: never Simultaneous)
  const composed = mode === 'approach-a'
    ? Gesture.Race(tapGesture, panGesture, pinchGesture)
    : Gesture.Race(tapGesture);  // approach-b: only tap

  return (
    <View style={[{ flex: 1 }, style]}>
      <Pdf
        source={source}
        page={pageIndex + 1}                            // react-native-pdf is 1-indexed
        onLoadComplete={(_n, _path, dims) => setActivePageRect(dims)}
        onPageChanged={(page) => onPageChanged?.(page - 1)}
        style={{ flex: 1 }}
        // CRITICAL: do NOT wrap in ScrollView (PITFALLS #2)
        // <Pdf> owns its internal scroll; the overlay sits on top.
      />
      <GestureDetector gesture={composed}>
        <View
          style={{
            position: 'absolute',
            top: 0, left: 0, right: 0, bottom: 0,
            // Approach B uses 'box-only' so taps register but pinch/pan
            // pass through to the underlying <Pdf>. Approach A uses 'auto'
            // so the overlay is the sole touch authority.
            backgroundColor: 'transparent',
          }}
          pointerEvents={mode === 'approach-a' ? 'auto' : 'box-only'}
        />
      </GestureDetector>
    </View>
  );
}
```

Naming notes (per CONVENTIONS.md + PATTERNS.md §"Naming exception"):
- Filename is PascalCase (`PdfGestureOverlay.tsx`) — matches `CaptureScreen.tsx` / `CameraCapture.tsx` mobile convention.
- Function is named export: `export function PdfGestureOverlay(...)` — no default export.
- Imports order per CONVENTIONS.md §"Import Organization": React → RN → third-party → @walkthrough/shared → @/ → relative.

Do NOT modify `apps/mobile/src/features/capture/CaptureScreen.tsx` — that file is on the DO NOT CHANGE list. Phase 4 wires the overlay into the capture screen; Phase 1 only ADDS the overlay file alongside.
  </action>
  <verify>
    <automated>cd apps/mobile && npx tsc --noEmit 2>&1 | tee /tmp/overlay-tsc.log; grep -E "src/features/capture/PdfGestureOverlay\.tsx" /tmp/overlay-tsc.log && exit 1; echo "OK"</automated>
  </verify>
  <acceptance_criteria>
    - File `apps/mobile/src/features/capture/PdfGestureOverlay.tsx` exists.
    - File contains `import { Gesture, GestureDetector } from 'react-native-gesture-handler'` (verbatim).
    - File contains `import Pdf from 'react-native-pdf'` (verbatim).
    - File contains `import { toCanonical, type PageRotation, type PinCoord } from '@walkthrough/shared'` (verbatim).
    - File contains `Gesture.Race(` (NOT `Gesture.Simultaneous`).
    - File does NOT contain `Gesture.Simultaneous` anywhere (anti-pattern per PITFALLS #2).
    - File does NOT contain `<ScrollView` wrapping `<Pdf>` (anti-pattern per PITFALLS #2).
    - File contains `pointerEvents={mode === 'approach-a' ? 'auto' : 'box-only'}` (the Approach A/B switch).
    - File contains `export function PdfGestureOverlay(` (named export, no default).
    - File contains `export type PdfGestureOverlayProps` (props type also exported).
    - File contains `onTapRaw?:` in the props type (raw-px callback for spike-screen debug overlay; WARNING #3 fix).
    - File contains `onTapRaw?.({` (the actual call inside the tap onEnd, fired BEFORE the canonical-coord callback).
    - `cd apps/mobile && npx tsc --noEmit` shows no errors specifically about `PdfGestureOverlay.tsx` (other apps/mobile/ TODO-punted errors from Plan 01 are acceptable).
    - File `apps/mobile/src/features/capture/CaptureScreen.tsx` is UNCHANGED (`git status apps/mobile/src/features/capture/CaptureScreen.tsx` shows no modification).
  </acceptance_criteria>
  <done>
    PdfGestureOverlay.tsx exists with Approach A/B mode switch, Gesture.Race composition, no ScrollView wrap, named export of component + props type, mobile typechecks; CaptureScreen.tsx is untouched.
  </done>
</task>

<task type="auto">
  <name>Task 3: Implement PdfGestureOverlay.spike.tsx (standalone hardware-test screen)</name>
  <files>apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx</files>
  <read_first>
    - apps/mobile/src/features/capture/PdfGestureOverlay.tsx (the overlay just created — confirm prop names before importing)
    - apps/mobile/src/features/capture/CaptureScreen.tsx (analog for general screen layout, useState patterns, debug overlays)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"File location" + §"Code skeleton" (lines ~733-875 — spike screen mounts overlay against fixture PDF)
    - .planning/phases/01-foundations-spikes/01-PATTERNS.md §"No Analog Found" (this is a one-off spike screen; follow CaptureScreen layout)
  </read_first>
  <action>
Create `apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx` as a standalone screen mounting the overlay against the bundled fixture PDF. The screen has:
- A toggle button to switch between Approach A and Approach B mid-test (so the user can validate both during a single device session)
- A page selector for the multi-page navigation scenario
- A debug overlay showing the most recent tap coords (CSS px) and resulting canonical PinCoord, plus a tap counter
- A list of placed pins (so the user can visually confirm "no extraneous pins during pinch/pan")
- A clear-pins button

```typescript
// apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx
// SPIKE — kept for FND-03 hardware validation; remove in Phase 4 wiring.
// Reachable by temporarily editing App.tsx to render this screen during the spike.
// Do NOT commit nav wiring; this is a temporary entry point only.

import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { PinCoord } from '@walkthrough/shared';
import { PdfGestureOverlay, type GestureOverlayMode } from './PdfGestureOverlay';

// Bundled spike fixture (apps/mobile/assets/spike-fixture.pdf)
const FIXTURE_PDF = require('../../../assets/spike-fixture.pdf');

export function PdfGestureOverlaySpikeScreen() {
  const [mode, setMode] = useState<GestureOverlayMode>('approach-b');
  const [pageIndex, setPageIndex] = useState(0);
  const [pins, setPins] = useState<PinCoord[]>([]);
  const [lastTapPx, setLastTapPx] = useState<{ x: number; y: number } | null>(null);
  const [panCount, setPanCount] = useState(0);
  const [pinchCount, setPinchCount] = useState(0);

  return (
    <View style={styles.root}>
      <View style={styles.toolbar}>
        <Text style={styles.label}>FND-03 spike</Text>
        <Pressable
          onPress={() => setMode((m) => (m === 'approach-a' ? 'approach-b' : 'approach-a'))}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Mode: {mode}</Text>
        </Pressable>
        <Pressable
          onPress={() => setPageIndex((p) => Math.max(0, p - 1))}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Prev page</Text>
        </Pressable>
        <Text style={styles.label}>Page {pageIndex + 1}</Text>
        <Pressable
          onPress={() => setPageIndex((p) => p + 1)}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Next page</Text>
        </Pressable>
        <Pressable onPress={() => setPins([])} style={styles.button}>
          <Text style={styles.buttonText}>Clear ({pins.length})</Text>
        </Pressable>
      </View>

      <View style={styles.pdfArea}>
        <PdfGestureOverlay
          source={FIXTURE_PDF}
          pageIndex={pageIndex}
          pageRect={null}
          rotation={0}
          mode={mode}
          onTapPlace={(coord) => {
            setPins((prev) => [...prev, coord]);
          }}
          onTapRaw={(px) => setLastTapPx(px)}
          onPanStart={() => setPanCount((c) => c + 1)}
          onPinchStart={() => setPinchCount((c) => c + 1)}
          onPageChanged={(p) => setPageIndex(p)}
        />
      </View>

      <ScrollView style={styles.debug}>
        <Text style={styles.debugTitle}>
          Pins on this page: {pins.filter((p) => p.pageIndex === pageIndex).length}
          {'  |  Pans: '}{panCount}{'  |  Pinches: '}{pinchCount}
        </Text>
        {lastTapPx ? (
          <Text style={styles.debugLine}>
            Last tap px: ({lastTapPx.x.toFixed(1)}, {lastTapPx.y.toFixed(1)})
          </Text>
        ) : null}
        {pins.slice(-10).map((p, i) => (
          <Text key={i} style={styles.debugLine}>
            #{pins.length - 10 + i + 1}: page {p.pageIndex} ({p.xPct.toFixed(4)}, {p.yPct.toFixed(4)})
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  toolbar: {
    flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap',
    paddingTop: 50, paddingHorizontal: 8, paddingBottom: 8, gap: 6, backgroundColor: '#222',
  },
  label: { color: '#fff', fontSize: 12, marginHorizontal: 4 },
  button: { backgroundColor: '#444', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 4 },
  buttonText: { color: '#fff', fontSize: 12 },
  pdfArea: { flex: 1, backgroundColor: '#888' },
  debug: { backgroundColor: '#111', maxHeight: 160, padding: 8 },
  debugTitle: { color: '#0f0', fontSize: 12, marginBottom: 4 },
  debugLine: { color: '#ccc', fontSize: 11, fontFamily: 'monospace' },
});
```

The fixture PDF is loaded via `require('../../../assets/spike-fixture.pdf')` — Expo's metro bundler handles `.pdf` as a static asset and produces a `{ uri: string }` object that `react-native-pdf` accepts as `source`.

To reach the spike screen, the user temporarily edits `apps/mobile/App.tsx` to render `<PdfGestureOverlaySpikeScreen />` instead of the normal nav root. Do NOT commit that App.tsx edit — it's per-spike-session only. (This avoids modifying any production navigation wiring during Phase 1.)

If `App.tsx` does not exist or has a different structure than expected, the user can also reach it via a debug menu or by changing the initial route — the exact wiring is left to the user's discretion since it's ephemeral.
  </action>
  <verify>
    <automated>cd apps/mobile && npx tsc --noEmit 2>&1 | tee /tmp/spike-tsc.log; grep -E "src/features/capture/PdfGestureOverlay\.spike\.tsx" /tmp/spike-tsc.log && exit 1; echo "OK"</automated>
  </verify>
  <acceptance_criteria>
    - File `apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx` exists.
    - File imports `PdfGestureOverlay` from `./PdfGestureOverlay` (verbatim).
    - File contains `require('../../../assets/spike-fixture.pdf')` (verbatim).
    - File contains `useState<GestureOverlayMode>('approach-b')` (or `'approach-a'` — either default is acceptable as long as the toggle button works).
    - File contains a Pressable that toggles `mode` between 'approach-a' and 'approach-b' at runtime.
    - File contains `onTapRaw={(px) => setLastTapPx(px)}` (wires the raw-px callback to state — WARNING #3 fix; previously setLastTapPx was declared but never called, leaving the "Last tap px" debug line permanently null).
    - File contains debug rendering of pin coordinates (xPct, yPct) AND a pan/pinch counter.
    - File contains `export function PdfGestureOverlaySpikeScreen` (named export, no default).
    - `cd apps/mobile && npx tsc --noEmit` shows no errors specifically about `PdfGestureOverlay.spike.tsx`.
  </acceptance_criteria>
  <done>
    Spike screen exists with mode toggle + page selector + pin counter + debug overlay; loads fixture PDF; mobile typechecks.
  </done>
</task>

<task type="checkpoint:human-verify" gate="blocking">
  <name>Task 4: Run the FND-03 hardware validation matrix on iPhone 17 Pro Max + non-Pixel Android</name>
  <what-built>
- `apps/mobile/src/features/capture/PdfGestureOverlay.tsx` — the production-bound transparent gesture overlay (Phase 4 imports this wholesale).
- `apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx` — a spike screen with mode toggle (Approach A/B), page selector, pin list, and debug overlay showing tap coords + pan/pinch counters.
- `apps/mobile/assets/spike-fixture.pdf` — a 2-3 page test PDF with corner markings and a 100pt grid for visual targeting.
- The Expo dev client (built in Plan 03) is installed on both devices via the iOS path chosen in Plan 03's decision (Mac or EAS) and `expo run:android` for Android.

The user must temporarily edit `apps/mobile/App.tsx` to render `<PdfGestureOverlaySpikeScreen />` so the spike screen is reachable on the device. This edit is per-session only and MUST NOT be committed.
  </what-built>
  <how-to-verify>
**Setup (one-time, both devices):**
1. Confirm the Expo dev client from Plan 03 is installed on iPhone 17 Pro Max and on the Android device named in `01-03-DECISIONS.md`.
2. Temporarily edit `apps/mobile/App.tsx` to render `<PdfGestureOverlaySpikeScreen />` (import from `'./src/features/capture/PdfGestureOverlay.spike'`).
3. Start metro: `cd apps/mobile && npx expo start --dev-client`.
4. Connect each device (USB or same Wi-Fi); open the dev client; load the JS bundle.

**Hardware validation matrix (per RESEARCH.md §"Hardware validation checklist (matches CONTEXT.md acceptance criteria)"):**

For BOTH iPhone 17 Pro Max AND the chosen non-Pixel Android device, walk through these 7 scenarios. Toggle Approach via the spike-screen mode button. Record per-device pass/fail.

| # | Scenario | iPhone | Android | Pass criterion |
|---|----------|--------|---------|----------------|
| 1 | Tap places pin within ±2 CSS px of touch point at default zoom | ☐ | ☐ | Pin centers visually on the finger lift point. Tap each of the 9 grid intersections on page 1; all 9 pins should land within the 100pt grid square they were tapped in. ALSO: read the now-populated `Last tap px:` line in the debug overlay (wired via `onTapRaw` per WARNING #3 fix) and confirm it matches the px coordinate of where your finger touched (±2 CSS px). |
| 2 | Pinch-to-zoom does NOT fire Gesture.Tap | ☐ | ☐ | Clear pins; pinch in/out 5×; no extraneous pins appear in the pin list. |
| 3 | Pan does NOT fire Gesture.Tap | ☐ | ☐ | Clear pins; pan around the page 10×; no extraneous pins. |
| 4 | No `PinchGestureHandler is deprecated` warnings in Metro / logcat | ☐ | ☐ | Console clean. Confirms we use the new Gesture.* API not the legacy *GestureHandler components. |
| 5 | Multi-page PDF page change re-measures pageRect | ☐ | ☐ | Tap a known point on page 1, swipe to page 2, tap the same visual point — both pins should report similar (xPct, yPct) values in the debug overlay. |
| 6 | Approach B: overlay does NOT eat pinch (pinch passes through to native) | ☐ | ☐ | In Approach B mode, pinch zooms the PDF smoothly via <Pdf>'s native handling. If broken → switch to Approach A, document. |
| 7 | Tap accuracy at 2× zoom matches at 1× zoom | ☐ | ☐ | At 1× zoom, tap a corner marking; at 2× zoom (pinch in), tap the same visual corner — both should report the same canonical (xPct, yPct) within ±0.005. |

**Screenshot moments (3-5 per device, save to `.planning/phases/01-foundations-spikes/spike-results/gesture-overlay/`):**

1. `iphone-tap-default-zoom.png` — iPhone screenshot showing pins on grid intersections at default zoom; debug overlay visible.
2. `iphone-tap-2x-zoom.png` — same iPhone, zoomed to 2×; pin lands precisely.
3. `iphone-pinch-no-stray-pins.png` — iPhone mid-pinch with empty pin list (proves pinch ≠ tap).
4. `iphone-multipage.png` — iPhone showing pin on page 2 after swiping from page 1.
5. `android-tap-default-zoom.png` — Android equivalent of #1.
6. `android-pinch-no-stray-pins.png` — Android equivalent of #3.
7. `console-clean.png` — Metro console screenshot showing no `PinchGestureHandler is deprecated` warnings.

(3-5 are sufficient per D-11 — pick the most informative subset.)

**Approach A vs Approach B decision:** Per RESEARCH.md, try Approach B first (preserves smooth GPU pinch). If Approach B fails on either device for scenarios 1, 2, 3, 5, or 7 (i.e. taps drift, pinch eats taps, or pinch is jerky), switch the mode toggle to Approach A and re-run the failing scenarios. Document which approach won (one approach must win on BOTH devices for the spike to PASS).

Reply with one of:
- `pass: approach-a` — all 7 scenarios pass on both devices using Approach A; pin Approach A in PdfGestureOverlay.tsx default for Phase 4.
- `pass: approach-b` — all 7 scenarios pass on both devices using Approach B; Phase 4 keeps Approach B as the default.
- `pass: split — iphone:approach-X, android:approach-Y` — both approaches needed across devices (this is a CONCERNING outcome; Phase 4 will need device-conditional logic).
- `fail: <one-line summary of which scenarios failed and on which device>` — at least one scenario fails on at least one device. Per D-12, Phase 1 stays open and a REDESIGN-FND-03.md must be written.

Revert any temporary edit to `apps/mobile/App.tsx` before reporting (the spike-session entry point should not be committed).
  </how-to-verify>
  <resume-signal>
Reply `pass: approach-a` OR `pass: approach-b` OR `pass: split — ...` OR `fail: <description>`. Task 5 will write RESULTS.md (and REDESIGN-FND-03.md if fail) accordingly.
  </resume-signal>
  <read_first>
    - apps/mobile/src/features/capture/PdfGestureOverlay.tsx (the overlay — confirm mode prop and behavior)
    - apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx (the spike screen — confirm mode toggle works)
    - .planning/phases/01-foundations-spikes/01-03-DECISIONS.md (Android device model + iOS build path)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"Hardware validation checklist" (lines ~850-872)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"If FND-03 (gesture overlay) fails" (the redesign branch)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md D-12 (fail = hard block + redesign discussion before Phase 4 plans are written)
  </read_first>
  <acceptance_criteria>
    - The user has reported one of the four resume signals.
    - At least 3 device screenshots exist under `.planning/phases/01-foundations-spikes/spike-results/gesture-overlay/`.
    - `apps/mobile/App.tsx` is in its pre-spike state (any temporary edit reverted; verify with `git diff apps/mobile/App.tsx` showing no changes).
    - `apps/mobile/src/features/capture/CaptureScreen.tsx` is unchanged (DO NOT CHANGE compliance).
  </acceptance_criteria>
</task>

<task type="auto">
  <name>Task 5: Write gesture-overlay/RESULTS.md (and REDESIGN-FND-03.md on fail)</name>
  <files>.planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md, .planning/phases/01-foundations-spikes/REDESIGN-FND-03.md</files>
  <read_first>
    - .planning/phases/01-foundations-spikes/spike-results/gesture-overlay/ (the screenshot files saved in Task 4 — list them for inclusion in RESULTS.md)
    - The user's resume signal from Task 4 (pass:approach-a/b/split or fail:...)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"If FND-03 (gesture overlay) fails" (lines ~1212-1228 — REDESIGN doc template)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md D-11 (RESULTS.md is the pass artifact: notes file + key screenshots, one pass/fail line per scenario, device + OS version recorded)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md D-12 (fail = hard block + redesign discussion)
  </read_first>
  <action>
**Step 1 — write `.planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md`** capturing the verdict matrix:

```markdown
# FND-03: Gesture Overlay on react-native-pdf — Hardware Spike Results

**Date:** [today]
**Devices:**
  - iPhone 17 Pro Max — iOS [version, e.g. 18.4]
  - [Android device from 01-03-DECISIONS.md] — Android [version]
**Approach chosen:** [approach-a OR approach-b OR split as reported]
**Verdict:** [PASS | FAIL]

## Scenario matrix (per CONTEXT.md acceptance criteria)

| # | Scenario | iPhone | Android | Notes |
|---|----------|--------|---------|-------|
| 1 | Tap places pin within ±2 CSS px of touch point at default zoom | [pass/fail] | [pass/fail] | [observations] |
| 2 | Pinch-to-zoom does NOT fire Gesture.Tap | [pass/fail] | [pass/fail] | |
| 3 | Pan does NOT fire Gesture.Tap | [pass/fail] | [pass/fail] | |
| 4 | No `PinchGestureHandler is deprecated` warnings in Metro / logcat | [pass/fail] | [pass/fail] | |
| 5 | Multi-page PDF page change re-measures pageRect | [pass/fail] | [pass/fail] | |
| 6 | Approach B: overlay does NOT eat pinch | [pass/fail/n-a] | [pass/fail/n-a] | n/a if Approach A was chosen |
| 7 | Tap accuracy at 2× zoom matches at 1× zoom | [pass/fail] | [pass/fail] | |

## Approach A vs B decision

[1-3 sentences explaining which approach won and why. If split, explain the device-conditional logic Phase 4 will need.]

## Screenshots

[List each screenshot file with a one-line caption.]
- `iphone-tap-default-zoom.png` — Pins on grid intersections, debug overlay visible.
- `iphone-pinch-no-stray-pins.png` — Mid-pinch, empty pin list.
- `android-tap-default-zoom.png` — Android equivalent.
- ...

## Implications for Phase 4

[If PASS:]
PdfGestureOverlay.tsx ships unchanged into Phase 4. Phase 4 imports
`{ PdfGestureOverlay }` from `apps/mobile/src/features/capture/PdfGestureOverlay`
and wires it into the rebuilt CaptureScreen.tsx. The spike screen
(PdfGestureOverlay.spike.tsx) can be deleted by Phase 4 or kept as a debug-only
sibling — Phase 4 planner's discretion.

Default mode for Phase 4: [approach-a OR approach-b OR device-conditional].

[If FAIL:]
Per D-12, Phase 1 stays open. See `.planning/phases/01-foundations-spikes/REDESIGN-FND-03.md`
for the redesign decision. Phase 4 plans CANNOT be written until the redesign
is captured.
```

**Step 2 — IF the user reported `fail:`, also write `.planning/phases/01-foundations-spikes/REDESIGN-FND-03.md`** following the RESEARCH.md fallback template:

```markdown
# REDESIGN: FND-03 Gesture Overlay

**Date:** [today]
**Triggered by:** [which scenario(s) failed on which device(s)]

## What was tried

- Approach A (overlay owns all gestures): [outcome]
- Approach B (overlay owns tap only): [outcome]

## Why both approaches failed

[1-3 sentences]

## Proposed redesign: WebView-PDF + JS overlay

Replace `react-native-pdf` + native gesture overlay with `react-native-webview`
rendering a stripped-down PDF.js page (the same `pdfjs-dist` already locked for
web) + a JS overlay inside the WebView using DOM events.

### Pros
- Same coordinate space as web (already proven via Plan 01's coords.ts).
- No native gesture-bridge fighting.

### Cons
- WebView pinch/pan UX is worse than native.
- Bigger memory footprint.
- Harder to integrate with native camera and audio capture.

### Cost
- Re-spike + rewrite the gesture overlay file (~1 day).
- Phase 4 still uses the same coords.ts math.

### Stack changes required
- Add `react-native-webview` to apps/mobile dependencies.
- Bundle `pdfjs-dist` worker assets (the spike screen will need to load PDF.js bytes).
- Update STACK.md "What NOT to Use" to no longer block `react-native-webview`.
- Update PITFALLS.md to note the WebView fallback path and its known UX cost.

### Phase 4 impact
- `apps/mobile/src/features/capture/PdfGestureOverlay.tsx` is replaced wholesale.
- The rest of the capture screen wiring is unchanged.

## Decision

[User decision: proceed with WebView fallback / explore alternative / pause project / ...]
```

After writing, the plan is complete. The phase orchestrator will see the FAIL verdict and prevent Phase 4 plan generation until REDESIGN is resolved.
  </action>
  <verify>
    <automated>test -f .planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md && grep -E "Verdict: (PASS|FAIL)" .planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md && (! grep -q "FAIL" .planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md || test -f .planning/phases/01-foundations-spikes/REDESIGN-FND-03.md) && echo "OK"</automated>
  </verify>
  <acceptance_criteria>
    - `.planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md` exists.
    - RESULTS.md contains `Verdict: PASS` OR `Verdict: FAIL`.
    - RESULTS.md scenario matrix has pass/fail values for ALL 7 scenarios on BOTH devices.
    - RESULTS.md names the chosen approach (approach-a, approach-b, or split).
    - RESULTS.md references at least 3 screenshot file names that exist on disk.
    - IF verdict is FAIL: `.planning/phases/01-foundations-spikes/REDESIGN-FND-03.md` exists with proposed redesign + cost + Phase 4 impact.
    - IF verdict is FAIL: STATE.md should be updated by the orchestrator to mark Phase 1 as blocked (out of scope for this plan, but Plan 05's SUMMARY notes the dependency).
  </acceptance_criteria>
  <done>
    RESULTS.md captures full 7-scenario × 2-device matrix with verdict + chosen approach + screenshot references; on FAIL, REDESIGN-FND-03.md is written with the WebView fallback path.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Spike screen ↔ device user | Local gesture stream; no network |
| Bundled fixture PDF ↔ runtime | Static asset shipped in the dev client |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-05-01 | n/a | Gesture overlay (local-only event handling) | accept | Gesture events are local-only; no network surface, no user-input validation surface, no PII. |
| T-05-02 | Tampering | Spike-screen entry point committed to App.tsx by accident → debug screen ships in production | mitigate | Spike-screen is a SEPARATE file (`*.spike.tsx`) reached only via temporary App.tsx edit; the verify command checks `git diff apps/mobile/App.tsx` shows no changes after Task 4. Phase 4 can delete the *.spike.tsx file or mark with `// SPIKE — remove`. |
| T-05-03 | Tampering | CaptureScreen.tsx accidentally edited (DO NOT CHANGE violation) | mitigate | Verify command + acceptance criteria check `git status apps/mobile/src/features/capture/CaptureScreen.tsx` — no modifications. |
| T-05-04 | Information Disclosure | Spike-fixture PDF contains synthetic test content only | accept | The PDF is generated programmatically with grid markings — no real user data, safe to commit. |
</threat_model>

<verification>
- `apps/mobile/src/features/capture/PdfGestureOverlay.tsx` exists, uses Gesture.Race, no Simultaneous, no ScrollView wrap, supports approach-a / approach-b mode.
- `apps/mobile/src/features/capture/PdfGestureOverlay.spike.tsx` exists with mode toggle + page selector + debug overlay.
- `apps/mobile/assets/spike-fixture.pdf` exists, valid PDF, < 500 KB.
- `.planning/phases/01-foundations-spikes/spike-results/gesture-overlay/RESULTS.md` exists with full 7×2 matrix + verdict + chosen approach.
- At least 3 device screenshots saved alongside RESULTS.md.
- `apps/mobile/src/features/capture/CaptureScreen.tsx` unchanged (DO NOT CHANGE compliance).
- `apps/mobile/App.tsx` unchanged (no committed spike entry point).
- IF FAIL: `REDESIGN-FND-03.md` exists with WebView fallback path documented.
</verification>

<success_criteria>
- All 7 scenarios PASS on both iPhone 17 Pro Max + chosen Android device under either Approach A or Approach B.
- Approach A vs B decision documented for Phase 4 default.
- Production-bound `PdfGestureOverlay.tsx` exists at the path Phase 4 will import.
- DO NOT CHANGE files (CaptureScreen.tsx, App.tsx) untouched.
- IF FAIL: Phase 1 stays open, REDESIGN-FND-03.md captures the redesign decision.
</success_criteria>

<output>
After completion, create `.planning/phases/01-foundations-spikes/01-05-SUMMARY.md` documenting:
- The chosen approach (approach-a / approach-b / split) and rationale
- Per-device verdict (iPhone PASS, Android PASS — OR which scenarios failed)
- Default mode for Phase 4 (the value Phase 4 will pass to PdfGestureOverlay's `mode` prop)
- Whether REDESIGN-FND-03.md was written (and if so, what the proposed redesign is)
- Confirmation that CaptureScreen.tsx and App.tsx are unchanged
- Path to all screenshots and how many were saved per device
</output>
