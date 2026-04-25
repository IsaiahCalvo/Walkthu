# Phase 1: Foundations & Spikes - Research

**Researched:** 2026-04-25
**Domain:** Pure-TS contracts (coords math + typed offline outbox) + two real-device mobile spikes (transparent gesture overlay on `react-native-pdf`; resumable upload via `tus-js-client` with custom SQLite urlStorage) + Expo dev-client prebuild + one-screenshot legacy PDF visual confirm
**Confidence:** HIGH on coords helper design, HIGH on outbox shape, HIGH on tus urlStorage contract (interface verified directly from installed `node_modules/tus-js-client/lib/index.d.ts`), HIGH on tus + Supabase 6 MB chunk requirement (Context7 + Supabase docs), HIGH on react-native-pdf gesture overlay strategy (Context7 + verified API surface), HIGH on expo prebuild + config-plugin flow, HIGH on CONC-01 screenshot mechanics. MEDIUM on whether @config-plugins/react-native-pdf@13.0.0's prebuild output is fully compatible with Expo SDK 55 + RN 0.85.2 New Architecture (config-plugins major track expressly aligned with RN 7.x but some Expo SDK 55 + RN 0.85 combos may need a small Podfile patch — flagged for spike to surface).

## Summary

CONTEXT.md has already locked the architectural decisions (D-01..D-16). What CONTEXT.md does not say — and what this research adds — is the **mechanical detail** the planner needs to write tasks: the exact urlStorage interface methods (`findAllUploads`, `findUploadsByFingerprint`, `removeUpload`, `addUpload`) and which one tus actually calls at runtime (only `findUploadsByFingerprint` is invoked during normal upload + resume; the other three are interface-required but rarely hit), the exact tus 4.3.1 type signatures from the installed `lib/index.d.ts`, the canonical RN fingerprint format (`tus-rn/<name>/<size>/<exifHash>/<endpoint>`), the specific `react-native-pdf` callback surface (no `(x,y)` from `onPageSingleTap`, only page number — confirming the transparent-overlay strategy is mandatory not optional), the exhaustive-switch test pattern that catches missing variants at TS compile time AND at vitest runtime, and the precise `Gesture.Race(Tap, Pan, Pinch)` skeleton with `simultaneousHandlers` set to the empty array (never `Gesture.Simultaneous` between Tap and Pan — that's the documented drift pitfall).

**Primary recommendation:** Land `coords.ts` + `outbox.ts` (with full vitest coverage including round-trip + assertNever exhaustiveness) before either spike runs, then prebuild the dev client with the three config plugins, then run the gesture spike on iPhone first (lower-risk hardware), then the tus spike. Both spikes write through the new typed outbox so the type design gets sanity-checked under real use. The legacy PDF screenshot is a 2-minute task that can run any time before Phase 2 starts and has no dependencies — schedule it last so it doesn't block anything.

## User Constraints (from CONTEXT.md)

### Locked Decisions

**Coordinate contract (FND-01):**
- **D-01:** Persisted shape `{ pageIndex: number, xPct: number, yPct: number }` where `xPct`/`yPct` are **fractions in 0–1** (NOT 0–100). Field name `xPct` is kept for REQUIREMENTS.md consistency but means "fraction of page width / height." Round to **4 decimal places** at persist time.
- **D-02:** Existing `Node.x` / `Node.y` in `packages/shared/src/types.ts` are **replaced** with `pageIndex` + `xPct` + `yPct`. SQL backfill / `(50,50)` placeholder zero-out is Phase 6 (CONC-04), NOT Phase 1.
- **D-03:** Rotation is a first-class parameter from day one. Helper functions take a `rotation` arg ∈ {0, 90, 180, 270}. Snapshot tests cover all four rotations + a `toCanonical(fromCanonical(p)) === p` round-trip property test.
- **D-04:** Helpers live in `packages/shared/src/coords.ts` as **pure functions** — no Supabase / DOM / RN imports. Two functions: px → canonical and canonical → px. Naming is planner's discretion (`toCanonical`/`fromCanonical` or `pxToPagePercent`/`pagePercentToPx`); pick one and export through `index.ts`.

**Typed outbox (FND-02):**
- **D-05:** Outbox entries are a **discriminated union** keyed on `(entity × operation)`. Every variant has its own typed payload — no `payload: unknown`. Exported from `packages/shared/src/outbox.ts`.
- **D-06:** v1 covers **8 entities × 4 ops = 32 variants**: Walkthrough, Floor, FloorAsset, Node, NoteBlock, MediaAsset, AudioRecording, AudioRange × insert / update / delete / upload. Out: AnnotationStroke, Template, NodeType (v2).
- **D-07:** Phase 1 ships **types + unit tests only**. The mobile `localDatabase.ts` outbox table and `syncQueue.ts` keep using the existing untyped `SyncOperation` for now — Phase 5 wires the typed shape in.
- **D-08:** Each variant carries a **top-level `version: number`** (NOT inside payload), so Phase 5 version-aware upsert reads it without unwrapping.

**Spike execution (FND-03 + FND-04):**
- **D-09:** Both spikes run on **iPhone 17 Pro Max + a non-Pixel Android** (Samsung / Xiaomi / OnePlus — exact device TBD).
- **D-10:** Test flow is a **step-by-step checklist** the planner writes; the user walks through and reports per-step pass/fail. No on-device test runner.
- **D-11:** Pass artifact is a **notes file + key screenshots** under `.planning/phases/01-foundations-spikes/spike-results/`. One pass/fail line per scenario, device + OS version recorded, 3–5 screenshots at moments that matter.
- **D-12:** Fail policy is a **hard block + redesign discussion**. Phase 1 stays open until both spikes are green. A failed spike triggers an explicit redesign decision (FND-03 fallback: WebView-PDF + JS overlay; FND-04 fallback: chunked re-upload with fingerprint).

**Closing scope:**
- **D-13:** Spike code is **production-bound from day one**. Gesture overlay → `apps/mobile/src/features/capture/`. Custom tus urlStorage → `apps/mobile/src/sync/resumableUpload.ts` (file already exists as a stub).
- **D-14:** Phase 1 also does the **Expo dev client prebuild** with `@config-plugins/react-native-pdf@13.0.0` + `@config-plugins/react-native-blob-util@13.0.0` + `expo-audio` plugin (already partially registered).
- **D-15:** CONC-01 = **one screenshot in Chrome** of `/walkthroughs/[id]` rendering a PDF, saved to phase folder. Two-minute task.
- **D-16:** Build order is **contracts first, spikes second**. `coords.ts` + `outbox.ts` (with tests) land first, then spikes — spikes use the typed outbox to write their own entries, sanity-checking the type design.

### Claude's Discretion

- Exact function names in `coords.ts` (`toCanonical` / `fromCanonical` vs `pxToPagePercent` / `pagePercentToPx`).
- Internal helper structure within `coords.ts` (rotation matrix vs case statements, page-rect type).
- Test file layout (`coords.test.ts` next to source, snapshot vs in-line expectations).
- Spike checklist phrasing and screenshot scenarios.
- Whether the typed outbox uses class-based variants, plain objects, or `zod` schemas (no `zod` is in the stack today; **don't add one for this**).

### Deferred Ideas (OUT OF SCOPE)

- Wiring the typed outbox into mobile's live sync path → Phase 5.
- SQL backfill setting `version = 1` and zeroing legacy `(50,50)` pins → Phase 6 (CONC-04).
- AnnotationStroke / Template / NodeType outbox variants → v2 milestone.
- Multi-browser legacy preview confirmation (Safari / Firefox) → not pursued; internal demo only.
- Automated on-device test runner (Maestro / Detox) → manual checklist is sufficient.

## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| **FND-01** | Pin coordinates persist as `{ pageIndex, xPct, yPct }` in shared math (`packages/shared/src/coords.ts`) so web and mobile produce identical positions for the same pin. | §"Coords helper design" — function signatures, rotation matrix approach, exact vitest invocation. PITFALLS #3 verbatim guidance (4-decimal rounding, snapshot rotation 0/90/180/270, round-trip property test). |
| **FND-02** | A typed outbox (`packages/shared/src/outbox.ts`) describes every offline mutation by entity, payload shape, and version field. | §"Typed outbox design" — 32-variant discriminated union shape using namespace-per-entity, top-level `version: number` per D-08, exhaustive-switch test pattern with `assertNever`. |
| **FND-03** | Mobile real-device spike confirms a transparent gesture overlay on top of `react-native-pdf` captures pixel-precise tap coordinates and composes pinch + pan via `Gesture.Race()`. | §"react-native-pdf gesture overlay spike" — full code skeleton (`Gesture.Race(Tap, Pan, Pinch)`), file path (`apps/mobile/src/features/capture/PdfGestureOverlay.tsx`), 7-checklist hardware validation matching CONTEXT.md acceptance criteria. |
| **FND-04** | Mobile real-device spike confirms `tus-js-client` uploads a ~10 MB photo end-to-end to Supabase Storage and resumes after a force-kill using a SQLite-backed url storage. | §"tus-js-client resumable upload spike" — custom SQLite `urlStorage` skeleton implementing the exact 4-method interface from `lib/index.d.ts`, 6 MB chunkSize, `removeFingerprintOnSuccess: true`, fingerprint format, force-kill-and-resume hardware checklist. |
| **CONC-01** | The existing PDF preview fix on the legacy detail page is visually confirmed in a real browser before that page is replaced. | §"CONC-01 legacy screenshot" — exact route, browser, screenshot location, no-modify guarantee per DO-NOT-CHANGE. |

## Project Constraints (from CLAUDE.md / AGENTS.md)

- **Next.js is on a non-stable pre-release with breaking changes.** Read `node_modules/next/dist/docs/` before any web code. **Phase 1 has no web code changes** — only the CONC-01 visual screenshot of the legacy page (which is on the DO-NOT-CHANGE list). This constraint applies to every later phase that touches `apps/web/`.
- **Project conventions** (from `.planning/codebase/CONVENTIONS.md`):
  - Files: kebab-case (`coords.ts`, `outbox.ts`, `coords.test.ts`).
  - Functions: camelCase, named exports (no defaults), Input-object pattern for multi-param functions: `function pxToPagePercent(input: PxToPagePercentInput): PinCoord`.
  - Types: PascalCase, fields camelCase, snake_case only at SQL boundary.
  - Tests: Vitest, co-located as `{module}.test.ts`, run via `npm run test -w @walkthrough/shared`.
  - Shared package boundary: **no React, Next, Expo, or RN imports**. Pure functions only.
- **Native PDF on both platforms** is locked. No PDF rasterization pipeline, no WebView fallback in Phase 1 (WebView is the FND-03 *fallback* only).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Coordinate math (px ↔ canonical, rotation) | Shared (packages/shared) | — | Must be byte-identical web ↔ mobile. Pure-TS, zero platform deps per D-04. |
| Typed outbox shape (entity × op variants) | Shared (packages/shared) | — | Both web and mobile reference the same union; mobile mutates, web reads. Pure types, zero deps. |
| `react-native-pdf` rendering | Mobile native bridge | — | Requires custom dev client; cannot run in Expo Go. Web uses `react-pdf` (different lib, future Phase 2). |
| Gesture overlay (tap-to-place, pan, pinch) | Mobile UI (`apps/mobile/src/features/capture/`) | RN Gesture Handler (npm peer) | `react-native-pdf` does not emit (x,y) — only `onPageSingleTap(page)`. A transparent overlay layered above the PDF is the only way to get tap coords. |
| Resumable file upload | Mobile sync (`apps/mobile/src/sync/`) | Supabase Storage (TUS endpoint) | `tus-js-client` runs in-process on mobile; Supabase Storage is the sink. RN cannot use the default localStorage-backed urlStorage (`canStoreURLs === false`); custom SQLite urlStorage is required for cross-session resume. |
| Custom urlStorage (cross-session resume) | Mobile storage (`apps/mobile/src/sync/resumableUpload.ts` colocated) | SQLite (already initialized via `expo-sqlite`) | Persistence-required for survival across app force-kill. Lives next to the upload helper for cohesion. |
| Expo dev client prebuild | Mobile build pipeline (one-shot) | Config plugins (npm) | Rewrites `ios/` and `android/` native folders. Phase 1 establishes the dev client; later phases re-prebuild only when adding plugins. |
| CONC-01 PDF screenshot | Browser (no code) | — | Visual confirmation; no tier owns "code that runs" — it's a manual artifact. |

## Standard Stack

### Core (Phase 1 specifically)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| **vitest** | `^4.0.16` (already installed) | Unit tests for `coords.ts` + `outbox.ts` | Already the project's test runner; existing tests in `packages/shared/src/*.test.ts` use it. No new dep needed. |
| **typescript** | `^5.9.3` (already installed) | Discriminated union exhaustiveness via `assertNever`, conditional types for variant lookup | Built-in. The `case 'foo': ...; default: const _: never = x` pattern catches missing variants at compile time. |
| **react-native-pdf** | `7.0.4` `[VERIFIED: npm view react-native-pdf version → 7.0.4 on 2026-04-25]` | Native PDF rendering on iOS + Android (FND-03 spike target) | Locked in STACK.md. The 7.x line is the new-architecture (Fabric) rebuild required by Expo SDK 55. **6.x is blocked** per STACK.md §"What NOT to Use" (renders blank-white in RN 0.76+). |
| **react-native-blob-util** | `0.24.7` `[VERIFIED: npm view react-native-blob-util version → 0.24.7 on 2026-04-25]` | Required peer dep of `react-native-pdf` (file/blob bridge) | Mandatory pair; without it `react-native-pdf` won't link on iOS. |
| **@config-plugins/react-native-pdf** | `13.0.0` `[VERIFIED: npm view @config-plugins/react-native-pdf version → 13.0.0 on 2026-04-25]` | Expo prebuild plugin patching iOS Podfile + Android Gradle for `react-native-pdf` | Without it, `npx expo prebuild` won't add the native entries. Major version 13 tracks `react-native-pdf@7.x`. |
| **@config-plugins/react-native-blob-util** | `13.0.0` `[VERIFIED: npm view @config-plugins/react-native-blob-util version → 13.0.0 on 2026-04-25]` | Expo prebuild plugin for `react-native-blob-util` | Same major-version tracking story. |
| **react-native-gesture-handler** | `^2.31.1` (Expo SDK 55 baseline; already pulled by `react-native@0.85.2`) | `Gesture.Tap()`, `Gesture.Pan()`, `Gesture.Pinch()`, `Gesture.Race()`, `Gesture.Exclusive()` for FND-03 overlay | The modern `Gesture.*` API (v2) is the only supported path; `*GestureHandler` legacy components are deprecation-warned in SDK 55. |
| **react-native-reanimated** | `^4.3.0` (Expo SDK 55 baseline) | UI-thread shared values driving overlay transforms (optional for spike; required for Phase 4 zoom/pan polish) | Phase 1 spike does NOT require Reanimated worklets; tap math runs on JS thread. Pinch/pan smoothness is Phase 4's problem. Flag for the spike but don't block on it. |
| **tus-js-client** | `^4.3.1` (already installed at root + `apps/mobile`) `[VERIFIED: package.json + npm view tus-js-client version → 4.3.1]` | Resumable file upload to Supabase Storage TUS endpoint (FND-04 spike) | Already in the stack. Supabase Storage natively speaks TUS. **In RN `tus.canStoreURLs === false`** — custom urlStorage is mandatory for cross-session resume. |
| **expo-audio** | `^55.0.14` (already installed) `[VERIFIED: package.json + npm view expo-audio version → 55.0.14]` | Background-recording-capable mic API; the prebuild plugin sets `UIBackgroundModes` and `FOREGROUND_SERVICE_MICROPHONE` | Phase 1 only needs the prebuild plugin **registered with `enableBackgroundRecording: true`**. Actual background-audio QA is Phase 6 (AUD-05/AUD-06). |
| **expo-sqlite** | `^55.0.15` (already installed) `[VERIFIED: package.json]` | Persistence backend for the custom tus urlStorage | Already initialized via `apps/mobile/src/storage/localDatabase.ts`. The new urlStorage table piggybacks on the existing DB connection. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `@types/react-native-pdf` | bundled types in `react-native-pdf@7.x` | TS types for `<Pdf>` props/callbacks | No separate install needed. |

### Alternatives Considered (NOT used in Phase 1)

| Instead of | Could Use | Tradeoff | Verdict |
|------------|-----------|----------|---------|
| Discriminated union for outbox | Class hierarchy (`abstract class OutboxEntry`) | Encapsulates serialize logic but breaks JSON round-trip (D-08) and adds runtime weight | ❌ — pure types per D-05 |
| Discriminated union for outbox | Zod schemas (`z.discriminatedUnion`) | Runtime validation in addition to compile-time | ❌ — Claude's discretion explicitly says **don't add zod**; stack doesn't have it |
| `Gesture.Simultaneous(Tap, Pan, Pinch)` | — | Tap fires during pan = drift bug per PITFALLS #2 | ❌ — must be `Gesture.Race()` or `Gesture.Exclusive()` |
| Pixel coordinates persisted | — | Desync across DPRs and zoom | ❌ — STACK.md §"What NOT to Use", PITFALLS #3 |
| `react-native-pdf@6.x` | — | Renders blank-white on RN 0.76+ new arch | ❌ — STACK.md §"What NOT to Use" |
| WebView-PDF + JS overlay (FND-03 fallback) | `react-native-webview` | Worse perf, no native pinch | Only if FND-03 spike fails on hardware (D-12) |
| Chunked re-upload with fingerprint (FND-04 fallback) | Hand-rolled HTTP PATCH loop | Lose tus protocol benefits | Only if FND-04 spike fails on hardware (D-12) |

### Installation

```bash
# 1. Mobile app (apps/mobile) — install missing config plugins + native deps
cd apps/mobile
npx expo install react-native-pdf react-native-blob-util \
  @config-plugins/react-native-pdf @config-plugins/react-native-blob-util \
  react-native-gesture-handler react-native-reanimated

# Note: tus-js-client@^4.3.1 is already installed (verified in apps/mobile/package.json).
# expo-audio@^55.0.14 is already installed.
# expo-sqlite@^55.0.15 is already installed.

# 2. Register the three plugins in app.json (see §"Expo prebuild + 3 config plugins" below for the exact JSON)

# 3. Prebuild + dev client
npx expo prebuild --clean
npx expo run:ios       # builds the dev client and launches on connected iPhone
npx expo run:android   # same for Android

# Shared package: NO new deps (vitest + typescript already present)
```

### Version Verification Notes

All versions in this table were re-verified against the live npm registry on **2026-04-25** via `npm view <pkg> version`. STACK.md numbers and live registry match exactly. No version drift since stack research was authored.

## Coords helper design

### Function signature options

CONTEXT.md D-04 leaves naming to discretion but mandates the shape. Two viable signature pairs:

**Option A: `toCanonical` / `fromCanonical` (matches PITFALLS #3 vocabulary)**

```typescript
// packages/shared/src/coords.ts
export type PageRotation = 0 | 90 | 180 | 270;

export type PageRect = {
  width: number;   // CSS px on web, native points on RN — caller's responsibility
  height: number;
};

export type PinCoord = {
  pageIndex: number;
  xPct: number;    // 0..1, fraction of page width
  yPct: number;    // 0..1, fraction of page height
};

export type ToCanonicalInput = {
  pageIndex: number;
  pxX: number;     // tap coord relative to page surface top-left (CSS px or native pt)
  pxY: number;
  pageRect: PageRect;
  rotation: PageRotation;
};

export type FromCanonicalInput = {
  coord: PinCoord;
  pageRect: PageRect;
  rotation: PageRotation;
};

export type PixelPoint = { pxX: number; pxY: number };

export function toCanonical(input: ToCanonicalInput): PinCoord { /* ... */ }
export function fromCanonical(input: FromCanonicalInput): PixelPoint { /* ... */ }
```

**Option B: `pxToPagePercent` / `pagePercentToPx` (matches REQUIREMENTS.md FND-01 vocabulary)**

Same shape, different names. Both are equally valid per CONTEXT.md.

**Recommendation:** **Option A (`toCanonical` / `fromCanonical`)** — the vocabulary "canonical" reinforces "this is the persisted shape, every other coord system in the app is derived from it." That mental model travels better into Phase 5 (sync engine) and Phase 6 (backfill migration) than "page-percent" which sounds like one of many possible representations.

### Rotation handling

`PageRotation` is a literal union `0 | 90 | 180 | 270` (not `number`) so TS catches invalid inputs. Two implementation styles:

**Style 1: Case statement (recommended for readability)**

```typescript
function applyRotationForward(
  pxX: number, pxY: number, w: number, h: number, rotation: PageRotation
): { x: number; y: number; w: number; h: number } {
  // Returns coords in the page's "natural" (rotation=0) frame and the
  // natural width/height. PinCoord.xPct/yPct are computed against natural dims.
  switch (rotation) {
    case 0:   return { x: pxX,           y: pxY,           w,        h        };
    case 90:  return { x: pxY,           y: w - pxX,       w: h,     h: w     };
    case 180: return { x: w - pxX,       y: h - pxY,       w,        h        };
    case 270: return { x: h - pxY,       y: pxX,           w: h,     h: w     };
  }
}
```

**Style 2: Rotation matrix (more uniform but harder to debug)**

A 2×2 rotation matrix multiplied by `[pxX - cx, pxY - cy]` then translated back. Equally correct; case statement wins for a 4-value enum because the math is trivially auditable per case.

**Recommendation:** **Style 1 (case statement)**. Four cases, each one easy to eyeball. A unit test per rotation locks the behavior; a rotation-matrix style would invite "is the angle in degrees or radians?" bugs.

### Rounding policy (D-01: 4 decimal places)

```typescript
function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}
```

Apply at the **persist boundary** (inside `toCanonical`), not at the read boundary (inside `fromCanonical`). Rationale: CONTEXT.md says "rounded to 4 decimal places at persist time." If both directions rounded, the round-trip would compound rounding error. One-sided rounding plus an `Math.abs(diff) <= 1e-4` tolerance in the round-trip test gives clean semantics.

Clamp to [0, 1] after rounding to defend against floating-point drift on near-edge taps:

```typescript
function clampUnit(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}
```

### Round-trip test pattern

```typescript
// packages/shared/src/coords.test.ts
import { describe, expect, it } from "vitest";
import { toCanonical, fromCanonical, type PageRotation } from "./coords";

const ROTATIONS: PageRotation[] = [0, 90, 180, 270];

describe("coords helpers", () => {
  describe("rotation snapshots", () => {
    const rect = { width: 800, height: 600 };
    const sampleTaps = [
      { pxX: 0,    pxY: 0    },  // top-left corner
      { pxX: 800,  pxY: 0    },  // top-right
      { pxX: 0,    pxY: 600  },  // bottom-left
      { pxX: 400,  pxY: 300  },  // center
      { pxX: 137,  pxY: 489  },  // arbitrary
    ];

    for (const rotation of ROTATIONS) {
      for (const tap of sampleTaps) {
        it(`rotation=${rotation} tap=(${tap.pxX},${tap.pxY}) snapshot`, () => {
          const canonical = toCanonical({
            pageIndex: 0,
            pxX: tap.pxX,
            pxY: tap.pxY,
            pageRect: rect,
            rotation,
          });
          expect(canonical).toMatchSnapshot();
        });
      }
    }
  });

  describe("round-trip property: toCanonical ∘ fromCanonical ≈ identity", () => {
    const rect = { width: 1024, height: 768 };
    // Hand-rolled property test — 200 random pins per rotation.
    // No fast-check dependency; vitest already in stack, planner discretion to keep it simple.
    for (const rotation of ROTATIONS) {
      it(`rotation=${rotation} 200 random pins survive round-trip within 1e-4`, () => {
        for (let i = 0; i < 200; i++) {
          const original = {
            pageIndex: 0,
            xPct: Math.random(),
            yPct: Math.random(),
          };
          const px = fromCanonical({ coord: original, pageRect: rect, rotation });
          const back = toCanonical({
            pageIndex: 0,
            pxX: px.pxX,
            pxY: px.pxY,
            pageRect: rect,
            rotation,
          });
          expect(Math.abs(back.xPct - Math.round(original.xPct * 1e4) / 1e4))
            .toBeLessThanOrEqual(1e-4);
          expect(Math.abs(back.yPct - Math.round(original.yPct * 1e4) / 1e4))
            .toBeLessThanOrEqual(1e-4);
        }
      });
    }
  });

  describe("edge cases", () => {
    const rect = { width: 800, height: 600 };
    it("clamps negative tap to (0,0)", () => {
      const c = toCanonical({ pageIndex: 0, pxX: -5, pxY: -10, pageRect: rect, rotation: 0 });
      expect(c).toEqual({ pageIndex: 0, xPct: 0, yPct: 0 });
    });
    it("clamps over-bounds tap to (1,1)", () => {
      const c = toCanonical({ pageIndex: 0, pxX: 9999, pxY: 9999, pageRect: rect, rotation: 0 });
      expect(c).toEqual({ pageIndex: 0, xPct: 1, yPct: 1 });
    });
    it("rejects invalid rotation at compile time", () => {
      // @ts-expect-error — 45 is not a PageRotation
      toCanonical({ pageIndex: 0, pxX: 0, pxY: 0, pageRect: rect, rotation: 45 });
    });
  });
});
```

### Why no `fast-check`

CONTEXT.md "Claude's Discretion" allows the planner to choose the test framework details. `fast-check` is a property-test library that would generate randomized inputs more rigorously, but:

1. Adding a new dev dep contradicts the "demo without embarrassment" bar (don't gold-plate).
2. Hand-rolled `for (let i = 0; i < 200; i++)` is already adequate for a 4-line invariant.
3. `fast-check` adds 250 KB to the test runtime cold-start.

**Recommendation: hand-rolled loop, no `fast-check`.** If Phase 5 finds drift bugs that 200 random samples miss, add `fast-check` at that point.

### Exact vitest invocation

```bash
# From repo root
npm run test -w @walkthrough/shared

# Or directly inside the shared package
cd packages/shared
npx vitest run                    # one-shot, exits with code
npx vitest run coords.test.ts     # just this file
npx vitest                        # watch mode for dev
```

The existing `packages/shared/package.json` `test` script already runs `vitest run` — no script change needed.

### Re-export through `index.ts`

```typescript
// packages/shared/src/index.ts (modify to ADD)
export * from "./audio";
export * from "./notes";
export * from "./naming";
export * from "./storage";
export * from "./sync";
export * from "./types";
export * from "./coords";   // NEW
export * from "./outbox";   // NEW
```

## Typed outbox design

### The 32-variant problem

8 entities × 4 ops = 32 variants. A flat union of all 32 would be tedious to type and tedious to switch over. Three structural options:

**Option 1: Flat union (every variant inline)**

```typescript
export type OutboxEntry =
  | { entity: 'walkthrough'; op: 'insert'; payload: WalkthroughPayload; version: number }
  | { entity: 'walkthrough'; op: 'update'; payload: WalkthroughPayload; version: number }
  | { entity: 'walkthrough'; op: 'delete'; payload: { id: EntityId }; version: number }
  | { entity: 'walkthrough'; op: 'upload'; payload: { id: EntityId; localPath: string }; version: number }
  // ... 28 more lines ...
;
```

Pros: every variant visible. Cons: 32 lines, hard to scan.

**Option 2: Generic factory (`OutboxOp<E, O, P>`)**

```typescript
type OutboxOp<E extends string, O extends OutboxOperation, P> = {
  entity: E;
  op: O;
  payload: P;
  version: number;
};

export type OutboxEntry =
  | OutboxOp<'walkthrough', 'insert' | 'update', WalkthroughPayload>
  | OutboxOp<'walkthrough', 'delete', DeletePayload>
  | OutboxOp<'walkthrough', 'upload', UploadPayload>
  // ... 7 more entity blocks ...
;
```

Pros: ~24 lines, less repetition. Cons: discriminator reads as `entity + op` which is fine but the inferred type per variant is `OutboxOp<...>` (less idiomatic in TS error messages).

**Option 3: Namespace per entity, then union (RECOMMENDED)**

```typescript
import type {
  EntityId,
  Walkthrough, Floor, FloorAsset, Node,
  NoteBlock, MediaAsset, AudioRecording, AudioRange,
} from "./types";

// --- Common shapes ---
export type OutboxOperation = 'insert' | 'update' | 'delete' | 'upload';

type DeletePayload = { id: EntityId };
type UploadPayload = { id: EntityId; localPath: string; storagePath: string };

// --- Per-entity variants ---
export namespace WalkthroughOutbox {
  export type Insert = { entity: 'walkthrough'; op: 'insert'; payload: Walkthrough; version: number };
  export type Update = { entity: 'walkthrough'; op: 'update'; payload: Walkthrough; version: number };
  export type Delete = { entity: 'walkthrough'; op: 'delete'; payload: DeletePayload; version: number };
  export type Upload = { entity: 'walkthrough'; op: 'upload'; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace FloorOutbox { /* same shape with Floor payload */ }
export namespace FloorAssetOutbox { /* same shape with FloorAsset payload */ }
export namespace NodeOutbox { /* same shape with Node payload (post D-02 swap to pageIndex/xPct/yPct) */ }
export namespace NoteBlockOutbox { /* same shape with NoteBlock payload */ }
export namespace MediaAssetOutbox { /* same shape with MediaAsset payload */ }
export namespace AudioRecordingOutbox { /* same shape with AudioRecording payload */ }
export namespace AudioRangeOutbox { /* same shape with AudioRange payload */ }

// --- The union the rest of the app consumes ---
export type OutboxEntry =
  | WalkthroughOutbox.Any
  | FloorOutbox.Any
  | FloorAssetOutbox.Any
  | NodeOutbox.Any
  | NoteBlockOutbox.Any
  | MediaAssetOutbox.Any
  | AudioRecordingOutbox.Any
  | AudioRangeOutbox.Any;
```

Pros:
- Each entity's four variants are colocated (easy to read, easy to extend).
- The flat `OutboxEntry` union is what the sync engine and the tests consume.
- Each variant's discriminator is `(entity, op)` — TS narrows correctly when you switch on either or both.
- Follows the existing project pattern of "types declared next to where they're used" (per CONVENTIONS.md).
- Total file ~80 lines well-commented.

Cons: TypeScript namespaces are slightly out of fashion (modules are preferred for code), but they're idiomatic for **type-only grouping** and remain fully supported. If the planner prefers, replace `namespace X { export type ... }` with module-level `export type XOutboxInsert = ...` — same effect, slightly more typing.

**Recommendation: Option 3 (namespace per entity).** Clearest grouping, least repetition, easiest to add a new variant to a single entity.

### Where `version: number` lives (D-08 enforcement)

**Top-level on every variant**, NOT inside `payload`:

```typescript
type Insert = {
  entity: 'walkthrough';
  op: 'insert';
  payload: Walkthrough;     // payload itself may also have version (because Walkthrough extends SyncableEntity)
  version: number;          // ← THIS is what Phase 5's upsert reads
};
```

Note that `Walkthrough` (and most entities) already extends `SyncableEntity` which has its own `version: number`. The `version` field at the **outbox-entry level** is a snapshot of the version *at the time the operation was enqueued* — it may diverge from `payload.version` if the row mutates again locally before sync drains. This dual-version pattern matches what `packages/shared/src/sync.ts` already does (`baseVersion` vs `local.version` vs `remote.version` in `resolveIncomingEntity`).

A sanity unit test should verify they can differ:

```typescript
it("outbox version is independent of payload.version", () => {
  const entry: NodeOutbox.Update = {
    entity: 'nodes',
    op: 'update',
    payload: { ...someNode, version: 7 },  // payload version
    version: 5,                              // outbox version (older snapshot)
  };
  // No type error; both fields exist.
  expect(entry.version).not.toBe(entry.payload.version);
});
```

### Exhaustive-switch test pattern (the FND-02 acceptance criterion)

The point: TS catches missing `case` at compile time, vitest catches missing variants at runtime by iterating over a fixture covering all 32 combinations.

```typescript
// packages/shared/src/outbox.test.ts
import { describe, expect, it } from "vitest";
import type { OutboxEntry, OutboxOperation } from "./outbox";

// Compile-time exhaustiveness helper
function assertNever(x: never): never {
  throw new Error(`Unreachable: ${JSON.stringify(x)}`);
}

// One row per (entity, op) — 32 rows
const ALL_ENTRIES: OutboxEntry[] = [
  /* WalkthroughOutbox */
  { entity: 'walkthrough', op: 'insert', payload: makeWalkthrough(), version: 1 },
  { entity: 'walkthrough', op: 'update', payload: makeWalkthrough(), version: 1 },
  { entity: 'walkthrough', op: 'delete', payload: { id: 'w-1' }, version: 1 },
  { entity: 'walkthrough', op: 'upload', payload: { id: 'w-1', localPath: '/tmp/a', storagePath: 'a.bin' }, version: 1 },
  /* FloorOutbox, FloorAssetOutbox, NodeOutbox, NoteBlockOutbox,
     MediaAssetOutbox, AudioRecordingOutbox, AudioRangeOutbox — each with the same 4 ops */
  // ... 28 more entries, one per (entity, op)
];

// The exhaustive consumer — TypeScript fails to compile if a variant is missed.
// (Test the SAME function in coordsTests so a missing case both fails compile AND fails runtime.)
function describeEntry(e: OutboxEntry): string {
  switch (e.entity) {
    case 'walkthrough':    return `walkthrough/${e.op}`;
    case 'floor':          return `floor/${e.op}`;
    case 'floorAsset':     return `floorAsset/${e.op}`;
    case 'nodes':          return `nodes/${e.op}`;
    case 'noteBlock':      return `noteBlock/${e.op}`;
    case 'mediaAsset':     return `mediaAsset/${e.op}`;
    case 'audioRecording': return `audioRecording/${e.op}`;
    case 'audioRange':     return `audioRange/${e.op}`;
    default:               return assertNever(e);  // ← compile error if a variant is missed
  }
}

describe("typed outbox", () => {
  it("describes all 32 variants without throwing", () => {
    expect(ALL_ENTRIES.length).toBe(32);
    for (const entry of ALL_ENTRIES) {
      expect(describeEntry(entry)).toMatch(/^[a-zA-Z]+\/(insert|update|delete|upload)$/);
    }
  });

  it("round-trips through JSON.parse(JSON.stringify(entry)) unchanged", () => {
    for (const entry of ALL_ENTRIES) {
      const round = JSON.parse(JSON.stringify(entry));
      expect(round).toEqual(entry);
    }
  });

  it("preserves top-level version through serialize", () => {
    for (const entry of ALL_ENTRIES) {
      const round = JSON.parse(JSON.stringify(entry));
      expect(round.version).toBe(entry.version);
      expect(typeof round.version).toBe('number');
    }
  });

  // The negative test: removing a case breaks compile.
  // This is enforced via a compile-time-only file (no runtime assertion needed).
  // Document it inline so a future reader sees the contract:
  it("documentation: removing a case from describeEntry causes a TS compile error", () => {
    // No runtime expectation — the proof is that `npm run typecheck` fails
    // if any of the 8 entities or 4 ops is missing from the switch above.
    expect(true).toBe(true);
  });
});

// --- Fixture factories (real Walkthrough/Node/etc.) ---
function makeWalkthrough(): Walkthrough { /* minimal valid */ }
// ... etc.
```

### What "exhaustive" actually proves

- **Compile time:** `assertNever` in the `default` of any consumer switch fails to typecheck if a variant is missing. So when Phase 5's sync engine adds a new entity (or removes one), the planner gets immediate feedback.
- **Runtime:** The `ALL_ENTRIES` fixture has exactly 32 rows; a `length === 32` assertion catches accidental deletion. JSON round-trip catches any non-serializable shape (e.g., a `Date` slipping into a payload).

### Discriminator naming rationale

Variants discriminate on `(entity, op)`. TS can narrow on either:

```typescript
function isUpload(e: OutboxEntry): e is Extract<OutboxEntry, { op: 'upload' }> {
  return e.op === 'upload';
}

const uploads = entries.filter(isUpload);
// uploads is typed as the upload variants of every entity — useful for routing to fileSync vs metadata sync.
```

This naturally supports Phase 5's two-queue split (metadata ops → upsert path; upload ops → tus path).

## Expo prebuild + 3 config plugins

### What's already in `apps/mobile/app.json`

```json
{
  "expo": {
    "name": "Walkthrough",
    "newArchEnabled": true,                // ← Required for react-native-pdf 7.x
    "ios": {
      "infoPlist": {
        "NSMicrophoneUsageDescription": "...",
        "NSCameraUsageDescription": "...",
        "UIBackgroundModes": ["audio"]     // ← Already set; expo-audio plugin will reinforce
      }
    },
    "android": {
      "permissions": [
        "android.permission.RECORD_AUDIO",
        "android.permission.CAMERA",
        "android.permission.FOREGROUND_SERVICE",
        "android.permission.FOREGROUND_SERVICE_MICROPHONE"
      ]
    },
    "plugins": [
      ["expo-audio", { "microphonePermission": "..." }],   // ← Need to ADD enableBackgroundRecording: true
      ["expo-camera", { "cameraPermission": "...", "microphonePermission": false }],
      "expo-sqlite"
    ]
  }
}
```

### What Phase 1 needs to ADD

```json
{
  "expo": {
    "plugins": [
      "@config-plugins/react-native-blob-util",          // NEW — must come BEFORE react-native-pdf per the plugin's README
      "@config-plugins/react-native-pdf",                // NEW
      [
        "expo-audio",
        {
          "microphonePermission": "Walkthrough records master audio during site visits.",
          "enableBackgroundRecording": true              // NEW — flips Info.plist UIBackgroundModes + AndroidManifest FGS
        }
      ],
      ["expo-camera", { "cameraPermission": "...", "microphonePermission": false }],
      "expo-sqlite"
    ]
  }
}
```

**Plugin order matters:** `@config-plugins/react-native-blob-util` MUST come before `@config-plugins/react-native-pdf` because `react-native-pdf` declares it as a peer in its native build config. `[CITED: github.com/expo/config-plugins/tree/main/packages/react-native-pdf README]`

### Exact install commands

```bash
# Run from apps/mobile/
npx expo install \
  react-native-pdf \
  react-native-blob-util \
  @config-plugins/react-native-pdf \
  @config-plugins/react-native-blob-util \
  react-native-gesture-handler \
  react-native-reanimated
```

`expo install` (vs plain `npm install`) is required because Expo enforces version compatibility against the installed Expo SDK — it will pull versions known to work with SDK 55. `[CITED: docs.expo.dev/more/expo-cli#install]`

### What gets rewritten under `ios/` and `android/` after `npx expo prebuild --clean`

After running `npx expo prebuild --clean` from `apps/mobile/`:

**Created (or fully regenerated):**
- `apps/mobile/ios/` — full Xcode project including:
  - `Podfile` — gains `pod 'react-native-pdf'`, `pod 'react-native-blob-util'` lines.
  - `<AppName>/Info.plist` — `UIBackgroundModes` = `["audio"]`, `NSMicrophoneUsageDescription` set, `NSCameraUsageDescription` set.
  - `<AppName>/AppDelegate.swift` — RN bootstrap.
- `apps/mobile/android/` — full Gradle project including:
  - `app/build.gradle` — gains `implementation project(':react-native-pdf')` and `:react-native-blob-util'`.
  - `app/src/main/AndroidManifest.xml` — `<service android:foregroundServiceType="microphone">` from `expo-audio`'s `enableBackgroundRecording`, plus `RECORD_AUDIO`, `FOREGROUND_SERVICE_MICROPHONE`, `CAMERA`.
  - `settings.gradle` — `include ':react-native-pdf'`, `':react-native-blob-util'`.

**`.gitignore` implications:** Expo's default workflow is to `.gitignore` `ios/` and `android/` and treat `app.json` + `prebuild` as the source of truth — every developer re-runs prebuild to regenerate. Phase 1 should NOT commit `ios/` and `android/`. Verify that `apps/mobile/.gitignore` excludes both directories (it should already, as part of Expo's project template).

**Snapshotting for Phase 6 (AUD-05/AUD-06) prep:** PITFALLS #4 + #5 say "Snapshot Info.plist and AndroidManifest.xml into git" so background-audio bugs don't silently regress when prebuild is re-run. Phase 1 should NOT do this snapshot — it's Phase 6's job. But Phase 1 should write down the exact paths for Phase 6's planner:

- `apps/mobile/ios/<AppName>/Info.plist` — snapshot the `<key>UIBackgroundModes</key>` block.
- `apps/mobile/android/app/src/main/AndroidManifest.xml` — snapshot the `<service>` and `<uses-permission>` blocks.

### Re-prebuild gotchas

1. **`--clean` blows away manual edits to `ios/` and `android/`.** Use `--clean` for the first prebuild and any time `app.json` plugins change. Do NOT use it after manually editing native files (you wouldn't edit them anyway — Phase 1 has no manual native code).

2. **Pods install separately.** After prebuild, run:
   ```bash
   cd apps/mobile/ios
   pod install
   ```
   `expo run:ios` does this automatically; if running Xcode by hand, do it explicitly.

3. **Gradle sync is automatic on `expo run:android`** — no manual step.

4. **`newArchEnabled: true` is already in app.json** — required for `react-native-pdf@7.x`. Do NOT toggle this off.

5. **macOS-only for iOS prebuild.** The user's machine is Windows 11 per environment context. **iOS prebuild + iPhone deploy requires either: (a) a Mac (for `expo run:ios`), (b) EAS Build (cloud build service, free tier sufficient), or (c) Expo Go workaround which is BLOCKED for this milestone (`react-native-pdf` cannot run in Expo Go per STACK.md).** This is a real blocker — the planner must include an EAS Build path or arrange Mac access. See §"Risks & open questions" for fuller discussion.

6. **Android prebuild + deploy works on Windows** with Android Studio + Java 17 + ADB. Less friction than iOS.

### Verifying the prebuild succeeded

After prebuild, the planner should add a verification step to the plan:

```bash
# iOS
grep -l "react-native-pdf" apps/mobile/ios/Podfile.lock     # should match
grep "UIBackgroundModes" apps/mobile/ios/<AppName>/Info.plist  # should print [audio]

# Android
grep "react-native-pdf" apps/mobile/android/settings.gradle    # should match
grep "FOREGROUND_SERVICE_MICROPHONE" apps/mobile/android/app/src/main/AndroidManifest.xml
```

## react-native-pdf gesture overlay spike

### The constraint that drives the design

`react-native-pdf@7.x` exposes `onPageSingleTap(page)` that returns **only the page number, not (x, y)** `[VERIFIED: Context7 /wonday/react-native-pdf README, also confirmed in installed README]`. To get tap coordinates, the only viable strategy is a **transparent View positioned over the PDF surface** that captures gestures via `react-native-gesture-handler@2.x`'s `Gesture.*` API.

PITFALLS #2 reinforces: do NOT wrap `<Pdf>` in a `ScrollView` (steals pinch gestures); use `Gesture.Race()` not `Gesture.Simultaneous()` (avoids tap-during-pan drift); the legacy `*GestureHandler` components are deprecation-warned in SDK 55.

### File location (per D-13)

```
apps/mobile/src/features/capture/
├── PdfGestureOverlay.tsx          NEW — the spike; reused by Phase 4 wholesale
├── PdfGestureOverlay.spike.tsx    NEW — a standalone screen mounting the overlay against a fixture PDF for hardware testing
└── (CaptureScreen.tsx is NOT edited — DO NOT CHANGE list)
```

The spike screen (`PdfGestureOverlay.spike.tsx`) is the user-facing entry point during the spike — it pulls a known PDF from local storage (or bundled), mounts `<Pdf>` + the overlay, and shows a small debug overlay with the most recent tap coords + canonical PinCoord. Once the spike is green, Phase 4 imports `PdfGestureOverlay.tsx` directly into the rebuilt `CaptureScreen.tsx`.

### Code skeleton (what the spike implements)

```typescript
// apps/mobile/src/features/capture/PdfGestureOverlay.tsx
import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import {
  Gesture,
  GestureDetector,
  type GestureType,
} from 'react-native-gesture-handler';
import Pdf from 'react-native-pdf';
import { toCanonical, type PageRotation, type PinCoord } from '@walkthrough/shared';

export type PdfGestureOverlayProps = {
  source: { uri: string; cache?: boolean };
  pageIndex: number;          // 0-based; controlled by parent
  pageRect: { width: number; height: number } | null;  // updated from onLoadComplete
  rotation: PageRotation;
  onTapPlace: (coord: PinCoord) => void;
  onPanStart?: () => void;
  onPinchStart?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function PdfGestureOverlay({
  source,
  pageIndex,
  pageRect,
  rotation,
  onTapPlace,
  onPanStart,
  onPinchStart,
  style,
}: PdfGestureOverlayProps) {
  const [activePageRect, setActivePageRect] = useState<{ width: number; height: number } | null>(pageRect);

  // Tap — places a pin if it WINS the race (no concurrent pan/pinch)
  const tapGesture = Gesture.Tap()
    .maxDuration(250)
    .onEnd((event) => {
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

  // Pan — for future drag, also competes against tap
  const panGesture = Gesture.Pan()
    .minDistance(10)               // ignore micro-movements that should still register as taps
    .onStart(() => onPanStart?.());

  // Pinch — purely consumed by react-native-pdf's internal scaling, but we declare it here
  // so the Race knows pinch is a valid winner (Tap loses if pinch starts)
  const pinchGesture = Gesture.Pinch()
    .onStart(() => onPinchStart?.());

  // Race — first gesture to recognize wins; no Simultaneous (PITFALLS #2)
  const composed = Gesture.Race(tapGesture, panGesture, pinchGesture);

  return (
    <View style={[{ flex: 1 }, style]}>
      <Pdf
        source={source}
        page={pageIndex + 1}                    // react-native-pdf is 1-indexed
        onLoadComplete={(_n, _path, dims) => setActivePageRect(dims)}
        // CRITICAL: do NOT wrap in ScrollView (PITFALLS #2)
        // Let react-native-pdf own its internal scroll; the overlay sits on top.
        style={{ flex: 1 }}
      />
      <GestureDetector gesture={composed}>
        {/* Transparent absolute overlay covering exactly the PDF bounds */}
        <View
          style={{
            position: 'absolute',
            top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'transparent',
          }}
          pointerEvents="auto"
        />
      </GestureDetector>
    </View>
  );
}
```

**Key design notes:**

- `Gesture.Race(tap, pan, pinch)` — the first gesture to fully recognize wins. Tap recognizes on touch end (after `maxDuration(250)`); pan recognizes after `minDistance(10)`; pinch recognizes when a second finger touches. So a quick tap → Tap wins; a slow drag → Pan wins; two fingers → Pinch wins. This is the documented anti-drift composition.
- `pointerEvents="auto"` on the overlay — this means the overlay **blocks touches from reaching the underlying `<Pdf>`**. That's intentional: we want the overlay to be the single touch authority, and we tell `<Pdf>` to not bother with its own tap handling. `<Pdf>`'s pinch and pan still work because gesture-handler's `Gesture.Pinch()` and `Gesture.Pan()` correctly forward the gesture stream when they don't win the race? **No** — they don't. This is the subtle point: when the overlay captures gestures, `<Pdf>` doesn't get them. So the overlay must also drive zoom/pan, OR `<Pdf>`'s built-in pinch must remain reachable.

  **Two viable approaches the spike must pick between:**

  **Approach A — Overlay owns ALL gestures, drives `<Pdf>` via the `scale` and `page` props:**
  - Pros: One source of truth; predictable.
  - Cons: Loses the smooth GPU-accelerated pinch built into `<Pdf>`.

  **Approach B — Overlay owns ONLY tap; pinch/pan fall through to `<Pdf>`:**
  - Pros: Free smooth pinch.
  - Cons: Requires `pointerEvents="box-only"` (overlay receives touches but doesn't block) plus careful `simultaneousHandlers` config so the overlay's tap doesn't fire during `<Pdf>`'s pan. **This is the documented PITFALLS #2 risk surface.**

  **Recommendation for the spike: try Approach B first** because it preserves the native pinch UX, with `pointerEvents="auto"` and `Gesture.Race(tap)` only (no pan/pinch in the overlay). If on hardware the tap fires during a `<Pdf>` pan, fall back to Approach A. Document which approach won in `RESULTS.md`.

### Hardware validation checklist (matches CONTEXT.md acceptance criteria)

The 7 acceptance criteria from CONTEXT.md, mapped to per-device test scenarios:

| # | Scenario | iPhone 17 Pro Max | Non-Pixel Android | Pass criterion |
|---|----------|-------------------|---------------------|----------------|
| 1 | Tap places pin within ±2 CSS px of touch point at default zoom | ☐ | ☐ | Visual: pin centers on the finger lift point. Use a stress-tap grid screenshot. |
| 2 | Pinch-to-zoom does NOT fire `Gesture.Tap` | ☐ | ☐ | Pinch in/out 5×; no extraneous pins appear. |
| 3 | Pan does NOT fire `Gesture.Tap` | ☐ | ☐ | Pan around the page 10×; no extraneous pins. |
| 4 | No `PinchGestureHandler is deprecated` warnings in Metro / logcat | ☐ | ☐ | Console clean. (Confirms we're using the new `Gesture.Pinch()` API.) |
| 5 | Multi-page PDF page change works (overlay re-measures `pageRect`) | ☐ | ☐ | Tap on page 1, swipe to page 2, tap on page 2 → both pins land where tapped. |
| 6 | Overlay does NOT eat pinch (Approach B verification) | ☐ | ☐ | Pinch zooms the PDF smoothly via `<Pdf>`'s native pinch. If broken → switch to Approach A. |
| 7 | Tap accuracy at 2× zoom matches at 1× zoom | ☐ | ☐ | Place a pin, zoom to 2×, place another pin at the same visual point — both should report the same canonical coord. |

### Screenshot moments

Per D-11 ("3–5 screenshots at moments that matter"):

1. **Pin lands where finger touched at default zoom** — phone screenshot showing the placed pin and (in a debug overlay) the canonical `{xPct, yPct}`.
2. **Pin lands where finger touched at 2× zoom** — same as above but zoomed in.
3. **Pinch test, no stray pins** — screenshot mid-pinch.
4. **Multi-page navigation** — screenshot of pin on page 1, then pin on page 2.
5. **Console / logcat clean** — Metro screenshot or `adb logcat | grep -i deprecated` output.

Save under `.planning/phases/01-foundations-spikes/spike-results/gesture-overlay/` with names like `iphone-tap-default-zoom.png`, `android-pinch-test.png`, plus `RESULTS.md` summarizing pass/fail per row.

## tus-js-client resumable upload spike

### The constraint that drives the design

`tus.canStoreURLs === false` in React Native `[VERIFIED: Context7 /tus/tus-js-client + installed lib.esm/browser/isReactNative.js]`. The default `WebStorageUrlStorage` only works in the browser. For mobile cross-session resume (FND-04: force-kill mid-upload, reopen, resume), a **custom urlStorage backed by SQLite** must be implemented.

### The exact `UrlStorage` interface (from installed `lib/index.d.ts`)

```typescript
interface UrlStorage {
  findAllUploads(): Promise<Array<ListEntry>>;
  findUploadsByFingerprint(fingerprint: string): Promise<Array<ListEntry>>;
  removeUpload(urlStorageKey: string): Promise<void>;
  // Returns the URL storage key, which can be used for removing the upload.
  addUpload(fingerprint: string, upload: ListEntry): Promise<string>;
}

interface ListEntry {                          // exported as PreviousUpload
  size: number | null;
  metadata: { [key: string]: string };
  creationTime: string;
  urlStorageKey: string;
  uploadUrl: string | null;
  parallelUploadUrls: string[] | null;
}
```

`[VERIFIED: file C:\Users\icalvo\Documents\Codex\Walkthrough\node_modules\tus-js-client\lib\index.d.ts lines 69–86]`

**Which methods does the lib actually call?** Verified by greppping the installed `upload.js`:

| Method | Called by tus during normal upload + resume? |
|--------|--------------------------------------------|
| `findUploadsByFingerprint(fingerprint)` | **YES** — invoked from `findPreviousUploads()` (upload.js line 138) |
| `addUpload(fingerprint, upload)` | YES — when an upload is created and `storeFingerprintForResuming` is `true` (default) |
| `removeUpload(urlStorageKey)` | YES — when `removeFingerprintOnSuccess: true` and upload completes |
| `findAllUploads()` | NO — interface-required but never called by the lib internally; useful for "show user a list of orphaned uploads" UI which is out of Phase 1 scope |

So the implementation must satisfy all 4 to typecheck, but `findAllUploads` can return `[]` for Phase 1 if needed (recommended: implement it properly, it's trivial against SQLite).

### The fingerprint format on RN (from installed `fileSignature.js`)

```typescript
// Default RN fingerprint:
function reactNativeFingerprint(file, options) {
  var exifHash = file.exif ? hashCode(JSON.stringify(file.exif)) : 'noexif';
  return ['tus-rn', file.name || 'noname', file.size || 'nosize', exifHash, options.endpoint].join('/');
}
// e.g. "tus-rn/photo.jpg/1048576/-2138497123/https://xxx.supabase.co/storage/v1/upload/resumable"
```

`[VERIFIED: file C:\Users\icalvo\Documents\Codex\Walkthrough\node_modules\tus-js-client\lib.esm\browser\fileSignature.js]`

The fingerprint is **endpoint-included**, so the same file uploaded to two different Supabase projects produces different fingerprints — good. The default fingerprinter is fine; Phase 1 spike does NOT need to override it.

### Custom SQLite urlStorage skeleton

```typescript
// apps/mobile/src/sync/resumableUpload.ts (replaces the existing stub)
import * as tus from 'tus-js-client';
import { database } from '@/storage/localDatabase';

// --- Types matching tus-js-client@4.x interface ---
type ListEntry = {
  size: number | null;
  metadata: { [key: string]: string };
  creationTime: string;
  urlStorageKey: string;
  uploadUrl: string | null;
  parallelUploadUrls: string[] | null;
};

// --- One-time table init (called from initializeLocalDatabase or lazily) ---
export async function initTusUrlStorageTable() {
  const db = await database();
  await db.execAsync(`
    create table if not exists tus_url_storage (
      url_storage_key text primary key,
      fingerprint text not null,
      size integer,
      metadata text not null,            -- JSON
      creation_time text not null,
      upload_url text,
      parallel_upload_urls text,         -- JSON array or null
      created_at text not null default (datetime('now'))
    );
    create index if not exists idx_tus_fingerprint on tus_url_storage(fingerprint);
  `);
}

// --- The custom urlStorage ---
export class SqliteUrlStorage implements tus.UrlStorage /* if exported; else ad-hoc match */ {
  async findAllUploads(): Promise<ListEntry[]> {
    const db = await database();
    const rows = await db.getAllAsync<{
      url_storage_key: string;
      size: number | null;
      metadata: string;
      creation_time: string;
      upload_url: string | null;
      parallel_upload_urls: string | null;
    }>(`select url_storage_key, size, metadata, creation_time, upload_url, parallel_upload_urls
        from tus_url_storage`);
    return rows.map(rowToListEntry);
  }

  async findUploadsByFingerprint(fingerprint: string): Promise<ListEntry[]> {
    const db = await database();
    const rows = await db.getAllAsync<{
      url_storage_key: string;
      size: number | null;
      metadata: string;
      creation_time: string;
      upload_url: string | null;
      parallel_upload_urls: string | null;
    }>(
      `select url_storage_key, size, metadata, creation_time, upload_url, parallel_upload_urls
       from tus_url_storage where fingerprint = ?`,
      [fingerprint]
    );
    return rows.map(rowToListEntry);
  }

  async removeUpload(urlStorageKey: string): Promise<void> {
    const db = await database();
    await db.runAsync(
      `delete from tus_url_storage where url_storage_key = ?`,
      [urlStorageKey]
    );
  }

  async addUpload(fingerprint: string, upload: ListEntry): Promise<string> {
    const db = await database();
    // Generate a key (matches the WebStorage convention but with a more entropy)
    const urlStorageKey = `tus::${fingerprint}::${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    await db.runAsync(
      `insert into tus_url_storage
         (url_storage_key, fingerprint, size, metadata, creation_time, upload_url, parallel_upload_urls)
       values (?, ?, ?, ?, ?, ?, ?)`,
      [
        urlStorageKey,
        fingerprint,
        upload.size,
        JSON.stringify(upload.metadata),
        upload.creationTime,
        upload.uploadUrl,
        upload.parallelUploadUrls ? JSON.stringify(upload.parallelUploadUrls) : null,
      ]
    );
    return urlStorageKey;
  }
}

function rowToListEntry(row: {
  url_storage_key: string;
  size: number | null;
  metadata: string;
  creation_time: string;
  upload_url: string | null;
  parallel_upload_urls: string | null;
}): ListEntry {
  return {
    urlStorageKey: row.url_storage_key,
    size: row.size,
    metadata: JSON.parse(row.metadata),
    creationTime: row.creation_time,
    uploadUrl: row.upload_url,
    parallelUploadUrls: row.parallel_upload_urls ? JSON.parse(row.parallel_upload_urls) : null,
  };
}

// --- The upload helper using the custom urlStorage ---
type ResumableUploadInput = {
  supabaseUrl: string;
  accessToken: string;
  bucketName: string;
  objectPath: string;
  file: Blob | File;        // RN file objects work too — see Context7 snippet
  contentType: string;
  onProgress?: (sentBytes: number, totalBytes: number) => void;
};

const SUPABASE_TUS_CHUNK_SIZE = 6 * 1024 * 1024;  // 6 MiB — non-negotiable per Supabase docs

export function uploadToSupabaseStorageResumable(input: ResumableUploadInput): Promise<void> {
  const urlStorage = new SqliteUrlStorage();

  return new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(input.file, {
      endpoint: `${input.supabaseUrl}/storage/v1/upload/resumable`,
      retryDelays: [0, 1000, 3000, 5000, 10000, 20000],
      headers: {
        authorization: `Bearer ${input.accessToken}`,
        'x-upsert': 'true',
      },
      metadata: {
        bucketName: input.bucketName,
        objectName: input.objectPath,
        contentType: input.contentType,
        cacheControl: '3600',
      },
      chunkSize: SUPABASE_TUS_CHUNK_SIZE,             // ← MUST be exactly 6 MiB
      uploadDataDuringCreation: true,                  // Supabase recommendation
      removeFingerprintOnSuccess: true,                // ← per PITFALLS #8
      storeFingerprintForResuming: true,               // default true; explicit is good
      urlStorage,                                      // ← our custom SQLite-backed
      onError: reject,
      onProgress: input.onProgress,
      onShouldRetry: (err) => {
        // Don't retry auth failures; do retry network/server errors
        const status = (err as tus.DetailedError).originalResponse?.getStatus?.();
        if (status === 401 || status === 403) return false;
        return true;
      },
      onSuccess: () => resolve(),
    });

    // Resume from previous (cross-session) if any
    upload.findPreviousUploads().then((prev) => {
      if (prev.length > 0) {
        upload.resumeFromPreviousUpload(prev[0]);
      }
      upload.start();
    });
  });
}
```

### Critical config invariants

| Setting | Value | Why |
|---------|-------|-----|
| `chunkSize` | exactly `6 * 1024 * 1024` | Supabase rejects other sizes silently `[CITED: supabase.com/docs/guides/storage/uploads/resumable-uploads]` |
| `removeFingerprintOnSuccess` | `true` | Prevents orphaned tus_url_storage rows piling up `[CITED: PITFALLS #8]` |
| `storeFingerprintForResuming` | `true` (default) | Required for cross-session resume to work at all |
| `endpoint` | `${supabaseUrl}/storage/v1/upload/resumable` | The Supabase TUS endpoint URL |
| `headers.authorization` | `Bearer ${accessToken}` | Refresh proactively if upload duration > token TTL |
| `headers.x-upsert` | `'true'` | Allows re-upload to the same path (otherwise 409) |
| `metadata.bucketName` | bucket name | Goes in tus metadata, NOT URL |
| `metadata.objectName` | full storage path | Goes in tus metadata, NOT URL |
| `retryDelays` | `[0, 1000, 3000, 5000, 10000, 20000]` | Exponential backoff |
| `onShouldRetry` | reject 401/403, accept others | Don't burn retries on auth errors |

### Hardware validation checklist (FND-04)

Per CONTEXT.md acceptance criterion: "Given a ~10 MB photo upload from the iPhone, when the user force-kills the app at >50% progress and reopens, then the upload resumes within one chunk of where it stopped, the chunk size on the wire is exactly 6 MB, and Supabase Storage holds exactly one final object after completion."

Per-device matrix:

| # | Scenario | iPhone 17 Pro Max | Non-Pixel Android | Pass criterion |
|---|----------|-------------------|---------------------|----------------|
| 1 | Upload a ~10 MB photo end-to-end (no kill) | ☐ | ☐ | Object appears in Supabase Storage; one final object only. |
| 2 | Force-kill at >50%, reopen app, resume uploads automatically | ☐ | ☐ | Upload resumes; final object exactly one. |
| 3 | Network tab / proxy shows chunks of exactly 6,291,456 bytes (last may be smaller) | ☐ | ☐ | Confirms `chunkSize: 6 * 1024 * 1024` is honored. |
| 4 | After 24+ hours, force-killed-then-resumed upload returns 410 Gone, restarts cleanly | ☐ | ☐ | Resume URL TTL is 24h per Supabase docs; lib detects 410 and starts fresh. |
| 5 | `tus_url_storage` table is empty after a completed upload | ☐ | ☐ | Confirms `removeFingerprintOnSuccess: true` works. |
| 6 | Auth failure (e.g. expired token mid-upload) does NOT thrash retries | ☐ | ☐ | `onShouldRetry` returns false for 401/403. |
| 7 | App-relaunched-from-cold finds the in-flight upload via `findUploadsByFingerprint` | ☐ | ☐ | Test the cross-session contract end-to-end. |

### Screenshot moments

1. **Upload progress bar at ~60%** — phone screenshot.
2. **Force-kill moment** — same phone, app-switcher screenshot showing the Walkthrough app being swiped away.
3. **Reopen, upload resumes from ~60%** — phone screenshot showing progress bar continuing (not restarting from 0%).
4. **Supabase Storage dashboard showing exactly one object** — desktop screenshot (web).
5. **Network capture showing 6 MiB chunks** — Charles Proxy / mitmproxy / Reactotron screenshot, OR a logcat dump if proxy isn't easy.

Save under `.planning/phases/01-foundations-spikes/spike-results/tus-resumable/` with `RESULTS.md` plus `iphone-progress-60pct.png`, `iphone-force-kill.png`, `iphone-resume.png`, `supabase-final-object.png`, `chunk-size-evidence.png`.

### One-shot wiring spike

To minimize spike scope, the spike does NOT integrate with the live outbox or the metadata-row two-phase enqueue. It does the bare minimum:

1. A new debug screen `apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx` — pick a photo from camera roll, upload it, show progress. (Not wired into navigation; reachable from a dev-only menu or simply by editing `App.tsx` temporarily during the spike.)
2. After the spike passes, the helper `uploadToSupabaseStorageResumable` is left in `apps/mobile/src/sync/resumableUpload.ts` for Phase 5 to integrate.
3. The debug screen file can either be deleted post-spike or marked `// SPIKE — kept for reference, remove in Phase 5 integration`.

## CONC-01 legacy screenshot

### What CONC-01 asks for

> The existing PDF preview fix on the legacy detail page is visually confirmed in a real browser before that page is replaced.

### Exact steps for the user

1. **Start the web app:**
   ```bash
   npm run dev:web
   # Server starts at http://localhost:3001 (or whatever port the user has configured;
   # README says 3001, current next.config.ts is deleted but Next defaults to 3000)
   ```

2. **Sign in:** Open `http://localhost:3001` in Chrome (latest stable). Sign in with the user's Supabase account (the README mentions `EXPO_PUBLIC_SUPABASE_*` and `NEXT_PUBLIC_SUPABASE_*` env vars — assumes they're already set in `apps/web/.env.local`).

3. **Open or create a walkthrough that has a PDF floor asset.** If no walkthrough has a PDF yet, the user uploads one from the home page first (the existing upload-first home flow).

4. **Navigate to `http://localhost:3001/walkthroughs/<id>`** — the legacy detail page. The PDF preview is the `<AssetPreview>` component on lines 264–281 of `apps/web/src/app/walkthroughs/[id]/page.tsx`, rendering an `<iframe>` against a signed URL with PDF viewer params (`#toolbar=1&navpanes=0&view=FitH`).

5. **Verify the PDF renders** — the user should see the actual floor plan, not a "preview link could not be generated" placeholder. Browser-native PDF viewer (Chrome's PDF.js fork) handles the iframe automatically.

6. **Take a full-window screenshot:**
   - **macOS:** `Cmd+Shift+4`, draw region, save.
   - **Windows:** `Win+Shift+S`, region, save.
   - **Both:** Use Chrome DevTools → triple-dot menu → "Capture full size screenshot" for cleaner full-page output.

7. **Save the screenshot to:**
   ```
   .planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png
   ```

### Pass criterion

PDF visibly renders in the iframe. Acceptable if the iframe shows the PDF with Chrome's native PDF UI chrome (top toolbar with download/print buttons). NOT acceptable: blank iframe, "preview link could not be generated" text, or a 403/CORS error visible in DevTools.

### What to do if the PDF does NOT render (escalation path)

This is the actual reason CONC-01 exists — to surface a latent bug before Phase 2 deletes the page. If the screenshot fails:

1. Check DevTools Console for CORS errors.
2. Check the signed URL in DevTools Network tab — open it directly in a new tab.
3. Confirm Supabase Storage returns the bytes (`curl -I <signed-url>` should be 200).
4. If the iframe blocks the PDF for any reason (e.g. `Content-Security-Policy: frame-ancestors`), document the failure in `RESULTS.md` and escalate to user — Phase 2 may need a different rendering strategy (likely already planned with `react-pdf` per STACK.md, but the bug being latent today is a problem for any user demoing the current build).

### Why this is a 2-minute task

Per D-15: "Two-minute task; matches the 'demo without embarrassment' bar." If the iframe approach works (which is likely — it's a vanilla `<iframe>` with a public signed URL), this is just `start dev server → sign in → click walkthrough → screenshot → save`. No code changes, no installs.

### DO NOT modify

- `apps/web/src/app/walkthroughs/[id]/page.tsx` — explicitly on the DO NOT CHANGE list. CONC-01 is a visual confirmation, not a fix. Phase 2 replaces this page wholesale with the new viewer.

## Failure / redesign branches

Per D-12, both spikes have a hard-block + redesign-discussion fail policy. If either spike fails on hardware, Phase 1 stays open until a redesign decision is captured (a `REDESIGN.md` or new `CONTEXT.md` decisions section) BEFORE Phase 2/4/5 plans are written.

### If FND-03 (gesture overlay) fails

**Symptoms:**
- Tap drift > 2 CSS px.
- Pinch fires Tap (extraneous pins during pinch).
- Pan fires Tap.
- Overlay eats pinch (Approach B fails) AND Approach A produces choppy zoom.
- Console floods with `PinchGestureHandler is deprecated` warnings (signals wrong API version).

**Redesign option: WebView-PDF + JS overlay**

- Stack swap: replace `react-native-pdf` + native gesture overlay with `react-native-webview` rendering a stripped-down PDF.js page (the same `pdfjs-dist` already locked for web) + a JS overlay inside the WebView using DOM events.
- Pros: Same coordinate space as web (which is already proven); no native bridge fighting gestures.
- Cons: WebView pinch/pan UX is worse than native; bigger memory footprint; harder to integrate with native camera and audio capture flows.
- Cost: re-spike + rewrite the gesture overlay file (~1 day). Phase 4 still uses the same `coords.ts` math.
- Phase 4 impact: minimal — `apps/mobile/src/features/capture/PdfGestureOverlay.tsx` is replaced; the rest of the capture screen wiring is unchanged.

**Decision artifact:** Write `.planning/phases/01-foundations-spikes/REDESIGN-FND-03.md` documenting (a) which acceptance criteria failed, (b) why Approach A and Approach B both failed, (c) the WebView-PDF + JS overlay path, (d) what STACK.md and PITFALLS.md need to change.

### If FND-04 (tus resumable) fails

**Symptoms:**
- `findUploadsByFingerprint` returns `[]` after force-kill (custom urlStorage isn't being persisted before kill — likely a pending-write SQLite issue).
- Chunks on the wire are NOT 6 MiB (Supabase rejects).
- Upload restarts from byte 0 after kill instead of resuming.
- Resume URL returns 410 Gone immediately (24h TTL expired? Or auth header issue?).
- Orphaned upload objects accumulate in Supabase Storage.

**Redesign option: chunked re-upload with fingerprint (drop tus, hand-roll)**

- Stack swap: replace `tus-js-client` with a hand-rolled chunked uploader using Supabase Storage's standard upload API + a custom fingerprint-keyed checkpoint stored in SQLite.
- Each chunk is uploaded as a separate object (e.g. `<storagePath>.part-001`, `.part-002`); a final server-side concatenation step (Supabase Edge Function) assembles them.
- Pros: Full control over the protocol; no library magic.
- Cons: Loses the tus protocol's resume guarantees; need a server-side concat (new Edge Function); more moving parts.
- Cost: ~3 days (hand-rolled uploader + Edge Function + retry logic).
- Phase 5 impact: significant — the entire `fileSync.ts` design changes.

**Decision artifact:** Write `.planning/phases/01-foundations-spikes/REDESIGN-FND-04.md` documenting (a) which acceptance criteria failed, (b) what was tried (custom urlStorage variations, chunkSize variations), (c) the chunked-re-upload + Edge Function path, (d) what STACK.md and PITFALLS.md need to change.

### If both succeed (the expected path)

Phase 1 closes. Plans for Phases 2, 4, 5 can be written. STATE.md updates `current focus` to Phase 2.

## Risks & open questions

### 1. iOS prebuild + deploy from a Windows machine

**The biggest unflagged risk.** The user is on Windows 11 per environment context. `npx expo run:ios` requires a Mac (Xcode, iOS Simulator, code signing). For deploying to a real iPhone 17 Pro Max:

- **Option A: EAS Build** (Expo's hosted cloud build service) — free tier covers a few iOS dev builds per month. Configure via `eas.json`. The user installs the resulting `.ipa` via Apple's TestFlight or Expo Go's "install custom dev client" flow. **Adds friction but works from Windows.**
- **Option B: Borrow a Mac** for the spike build. Mac runs `expo run:ios`, USB-tethers the iPhone 17 Pro Max, builds to the device once, hands it back. The dev-client app stays on the iPhone for the duration of the spike.
- **Option C: Skip iPhone, do Android-only spike.** UNACCEPTABLE per D-09 ("Both spikes run on iPhone 17 Pro Max + a non-Pixel Android").

**Recommendation:** Plan should include EAS Build setup as a sub-task (`eas.json` config + free-tier account login). Estimate ~1 hour for first-time EAS config, then ~15 min per build (cloud compile time).

### 2. Pending Android device choice (CONTEXT.md `<pending_user_input>`)

CONTEXT.md flags this explicitly: "Android device model — must be resolved before Phase 1 execution starts. Plan should include this as an explicit 'wait state' task before scheduling FND-03 / FND-04 on Android."

**Acceptable choices per AUD-06:** Samsung (Galaxy S-series) or Xiaomi. OnePlus also fine per CONTEXT.md.

**Plan should include:** A "WAIT" task at the top of the plan: "User confirms Android device model. Plan does not proceed past this until the user names the device + Android OS version. The remaining Android scenarios depend on it." This is a 30-second user-input task that gates the Android half of both spikes.

### 3. `@config-plugins/react-native-pdf@13.0.0` + Expo SDK 55 + RN 0.85.2 compatibility

STACK.md asserts this combo works (HIGH confidence on docs). **However**, `react-native@0.85.2` is bleeding-edge (Nov 2025-era) and config-plugins major versions don't always perfectly track every minor RN version. The first prebuild + `expo run:ios` (or EAS build) is the actual proof. If it fails, common workarounds:

- Update `react-native-pdf` to a newer point release (check `npm view react-native-pdf versions`).
- Add a postinstall patch via `patch-package` (out of scope to plan for, but flag if needed).

Flag in plan: "If first prebuild fails on Pod install, escalate to user; do not silently downgrade RN."

### 4. `expo-audio` plugin schema for `enableBackgroundRecording`

CONTEXT.md and STACK.md both assert that `expo-audio` accepts `enableBackgroundRecording: true` as a plugin option. This is documented for Expo SDK 55 `[CITED: docs.expo.dev/versions/latest/sdk/audio]`. But the existing `app.json` does NOT have it set — only `microphonePermission`. Phase 1 ADDS this flag. The risk: if the plugin schema has changed in a SDK 55 patch release, the config could be silently ignored.

Verification step in plan: after prebuild, `grep "UIBackgroundModes" apps/mobile/ios/<AppName>/Info.plist` AND `grep "FOREGROUND_SERVICE_MICROPHONE" apps/mobile/android/app/src/main/AndroidManifest.xml` — both must match. If either is missing, the flag isn't taking effect.

### 5. `findAllUploads` vs `listAllUploads` interface mismatch in tus-js-client@4.3.1

There's an inconsistency in the **installed tus-js-client@4.3.1**:
- `lib/index.d.ts` declares the interface method as `findAllUploads()`.
- The bundled `NoopUrlStorage` in `lib.esm/noopUrlStorage.js` implements `listAllUploads()` (different name!).
- The runtime never actually calls `findAllUploads()` (verified by grep).

This is a known minor library bug — it doesn't affect runtime, but TypeScript typechecking against the d.ts requires `findAllUploads`. The custom `SqliteUrlStorage` MUST implement `findAllUploads` (matching the d.ts) to typecheck. Don't get confused by the NoopUrlStorage source — follow the .d.ts.

### 6. CONC-01 may not actually be broken

The screenshot task assumes the iframe-based PDF preview works. Per CONCERNS.md, this fix was implemented but not browser-validated. If the screenshot reveals it's broken, that's a Phase 1 issue that escalates: either (a) document as known broken and Phase 2 fixes via the new viewer, or (b) Phase 1 escalates to a quick fix. CONTEXT.md DO NOT CHANGE forbids editing the page in Phase 1. Recommend: if broken, document in `conc-01-results.md` and accept — Phase 2 deletes this page anyway, the screenshot proving "this is what the legacy looked like (broken)" is still informative.

### 7. Spike order matters

Recommend running spikes in this order:
1. **FND-04 (tus) first** if Mac access is uncertain — tus spike works on Android-only and doesn't strictly need iOS to validate the urlStorage contract (the SQLite layer is platform-agnostic; iOS just confirms the same code works on iOS). Avoids being blocked by Mac/EAS setup.
2. **FND-03 (gesture overlay) second** — has more visual variation across devices; benefits from running both iPhone and Android in succession to compare.

If Mac access is solid, run them in either order — but always finish iPhone for one spike before moving to Android for the same spike, to avoid context-switching cognitive load.

### 8. Open question: should the spike write to the typed outbox?

D-16 says: "spikes can use the typed outbox to write their own entries, which sanity-checks the type design." Interpretation: the gesture spike should call `enqueueOperation` with a typed `NodeOutbox.Insert` variant when a pin is placed, validating that the type design supports a real call site. The tus spike should similarly write a `MediaAssetOutbox.Upload` entry. **But D-07 says** "the mobile `localDatabase.ts` outbox table and `syncQueue.ts` keep using the existing untyped `SyncOperation` for now."

**Resolution:** The spikes can use `OutboxEntry` types in their **own code** (constructing values that match the type), then `JSON.stringify` those values into the existing `enqueueOperation(entity, entityId, op, payload)` call. The persistence layer stays untyped (D-07); the spike code uses the types as a sanity check (D-16). This satisfies both decisions.

### 9. `MediaAsset` type is missing `MediaAsset` (typo check)

Verifying `packages/shared/src/types.ts`: `MediaAsset` exists (line 63), `MediaKind` is `"photo" | "video"`. Outbox covers `MediaAsset` directly. No issue — flagging only because the entity name in CONTEXT.md D-06 reads naturally.

## Sources

### Primary (HIGH confidence)

- **Installed `tus-js-client@4.3.1` source code**:
  - `node_modules/tus-js-client/lib/index.d.ts` — canonical UrlStorage interface
  - `node_modules/tus-js-client/lib.esm/upload.js` (line 138) — verified `findUploadsByFingerprint` is the only urlStorage method invoked at runtime
  - `node_modules/tus-js-client/lib.esm/browser/fileSignature.js` — RN fingerprint format
  - `node_modules/tus-js-client/lib.esm/browser/isReactNative.js` — RN detection
  - `node_modules/tus-js-client/lib.esm/browser/urlStorage.js` — reference WebStorageUrlStorage (matches the contract that SqliteUrlStorage must satisfy)

- **Context7 `/tus/tus-js-client`** — `findPreviousUploads()`, `resumeFromPreviousUpload()`, custom `urlStorage` example, RN limitation (`canStoreURLs === false`).

- **Context7 `/wonday/react-native-pdf`** — confirmed `onPageSingleTap(page)` returns only page number (no x/y); confirmed prop list includes `scale`, `minScale`, `maxScale`, `fitPolicy`, `scrollEnabled`; no rotation event prop.

- **npm registry verification 2026-04-25** — `npm view <pkg> version` confirmed: `react-native-pdf@7.0.4`, `react-native-blob-util@0.24.7`, `@config-plugins/react-native-pdf@13.0.0`, `@config-plugins/react-native-blob-util@13.0.0`, `tus-js-client@4.3.1`, `expo-audio@55.0.14`.

- **`.planning/research/STACK.md`** — version locks, installation block, `app.json` plugins block.

- **`.planning/research/PITFALLS.md`** — Pitfall 2 (gesture conflicts), Pitfall 3 (coordinate drift, 4-decimal rounding, rotation snapshot tests), Pitfall 8 (tus 6 MB chunk, custom urlStorage, removeFingerprintOnSuccess, 24h URL TTL).

- **`.planning/research/ARCHITECTURE.md`** — outbox pattern, two-phase file sync pattern, mobile pan/zoom caveat (overlay strategy), build-order graph.

- **Existing project source** — `packages/shared/src/types.ts`, `packages/shared/src/sync.ts`, `packages/shared/src/index.ts`, `apps/mobile/src/sync/resumableUpload.ts` (existing stub), `apps/mobile/src/storage/localDatabase.ts` (outbox table reference), `apps/mobile/app.json`, `apps/web/src/app/walkthroughs/[id]/page.tsx` (CONC-01 target).

### Secondary (HIGH-MEDIUM confidence)

- **Supabase docs** — [Resumable Uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads) — 6 MB chunk size mandate, 24h URL TTL, `bucketName` + `objectName` in tus metadata.

- **Expo docs** — [Audio (SDK 55)](https://docs.expo.dev/versions/latest/sdk/audio) — `enableBackgroundRecording` plugin flag, `setAudioModeAsync`.

- **`@config-plugins/react-native-pdf` README** (GitHub: expo/config-plugins/tree/main/packages/react-native-pdf) — plugin order requirement (blob-util before pdf).

### Tertiary (MEDIUM confidence)

- Possible `@config-plugins/react-native-pdf@13.0.0` + RN 0.85.2 minor incompatibility — flagged as risk but not verified end-to-end (only the spike on hardware will prove this).

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `@config-plugins/react-native-pdf@13.0.0` cleanly prebuilds against Expo SDK 55 + RN 0.85.2 | Expo prebuild | First prebuild may fail; need patch-package or version bump. Mitigated by FND-03 spike surfacing the issue immediately. |
| A2 | iOS deploy is solvable from Windows via EAS Build (free tier covers a few dev builds) | Risks #1 | If EAS free tier insufficient, paid plan or Mac access required. Pre-spike sanity check: count expected builds. |
| A3 | The user's existing Supabase project has `walkthrough-assets` bucket configured to accept TUS uploads (it should — Supabase Storage TUS is enabled by default per Supabase docs) | tus spike | If TUS endpoint returns 404 on `/storage/v1/upload/resumable`, confirm bucket exists and Supabase project is on a plan that supports TUS. |
| A4 | `react-native-pdf` `<Pdf>` component does not need a separate `<View>` wrapper to receive an absolute-positioned overlay (i.e. just placing two children in a parent flex View works) | gesture overlay spike | If iOS misrenders, may need to wrap in `<View style={{flex:1, position:'relative'}}>` explicitly. Cosmetic, easily fixed. |
| A5 | The user's iPhone 17 Pro Max can install Expo dev clients via TestFlight or AltStore (Apple's signing requirements) | Risks #1 | If signing blocked, may need a paid Apple Developer account ($99/yr). For internal-use, TestFlight via free Apple ID + 7-day re-signing is acceptable. |
| A6 | "Two-decimal" vs "four-decimal" rounding produces the visible accuracy CONTEXT.md requires (~0.0001 of a 1024 px page = 0.1 px) | coords helper | If field accuracy needs more, bump to 6 decimals. Trivial change, unlikely needed. |

## Open Questions (RESOLVED)

1. **Android device model (Samsung / Xiaomi / OnePlus / specific model)**
   - What we know: AUD-06 prefers Samsung or Xiaomi; OnePlus also acceptable per CONTEXT.md.
   - What's unclear: which exact device the user has access to.
   - Recommendation: Plan includes a "WAIT" task at top: "User confirms Android device model + OS version. Spike Android scenarios cannot be scheduled without this."
   - **RESOLVED:** Plan 03 (01-03-expo-prebuild) Task 1 — decision checkpoint captures Samsung/Xiaomi/OnePlus model + OS version before Wave 3 hardware spikes can run.

2. **Mac access vs EAS Build for iOS spike**
   - What we know: User is on Windows 11. iOS prebuild needs Mac OR EAS Build.
   - What's unclear: Whether the user has Mac access or wants to set up EAS.
   - Recommendation: Plan includes an early sub-task: "Decide iOS build path: (a) borrow Mac, (b) set up EAS Build account + `eas.json`. Default to (b) if no answer."
   - **RESOLVED:** Plan 03 Task 1 — same checkpoint captures the iOS build path; affects all Wave 3 plans (05, 06).

3. **Bundled fixture PDF for the spike screen**
   - What we know: The spike screen needs a known PDF to render and test against.
   - What's unclear: Should it bundle a sample PDF in the repo (e.g. a 4-page test PDF), or pull from Supabase Storage on the user's account?
   - Recommendation: Bundle a small test PDF in `apps/mobile/assets/spike-fixture.pdf` for the spike duration; delete after spike closes. Avoids depending on user-uploaded content for spike repeatability.
   - **RESOLVED:** Plan 05 Task 1 — bundles a small test PDF in apps/mobile/assets/spike-fixture.pdf; deletion handled by Phase 4 cleanup per D-13 production-bound code rule.

4. **Whether to commit `ios/` and `android/` after prebuild**
   - What we know: Expo's default is to gitignore them; everyone re-prebuilds.
   - What's unclear: Whether the team wants a "prebuild-once-commit" flow for stability.
   - Recommendation: Follow Expo default — gitignore, re-prebuild as needed. Phase 6 will snapshot `Info.plist` and `AndroidManifest.xml` content into a separate doc for AUD-05/AUD-06 evidence, but the generated folders themselves stay out of git.
   - **RESOLVED:** Plan 03 Task 4 acceptance criteria — verifies `apps/mobile/.gitignore` lists the prebuild output directories (`ios/` and `android/`) so generated native folders don't pollute git.

5. **Should `coords.ts` export the round-trip helper as a public API (for Phase 4 / Phase 5 tests to reuse)?**
   - What we know: Round-trip is tested in Phase 1.
   - What's unclear: Whether downstream phase tests will want the same property test against their own PinCoord fixtures.
   - Recommendation: Don't export the helper — it's a test utility. If Phase 4 / Phase 5 want a property test, they can write their own four-line loop.
   - **RESOLVED:** Plan 01 — answer: NO. Round-trip is a test-only property; not exported from coords.ts. Public surface is the two named helpers + supporting types.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | All build tooling | ✓ (assumed; project requires it) | (project default per `package.json` engines unknown but >=18 implied by tus-js-client) | None — blocks everything |
| npm | Workspaces management | ✓ | (assumed) | None |
| Vitest 4 | Shared package tests | ✓ (already in `package.json` devDeps) | `^4.0.16` | None |
| TypeScript 5.9 | Compile-time exhaustiveness | ✓ | `^5.9.3` | None |
| Expo CLI | `npx expo install`, `npx expo prebuild`, `npx expo run:*` | ✓ via `npx` (no global install needed) | bundled with `expo@55.x` | None |
| Xcode | iOS prebuild + simulator + device deploy | ✗ (Windows machine) | — | EAS Build (Option A) or borrow Mac (Option B) — see Risks #1 |
| Android Studio + JDK 17 + ADB | Android prebuild + deploy | ☐ (likely available; not verified — assume present on Windows) | — | If absent, install Android Studio (~7 GB). Free, ~30 min one-time setup. |
| iPhone 17 Pro Max (physical) | FND-03 + FND-04 iOS spike | ☐ (user's primary device, per D-09) | iOS version TBD | None — D-09 mandates iPhone 17 Pro Max. |
| Non-Pixel Android phone (physical) | FND-03 + FND-04 Android spike | ☐ (TBD per pending user input) | TBD | None — wait state task in plan. |
| Supabase project with TUS-enabled storage bucket | FND-04 spike target | ☐ (assumed working from existing app config; not re-verified for TUS endpoint) | — | If TUS endpoint broken, escalate to user; Supabase TUS is default-on per docs. |
| Chrome (latest) | CONC-01 screenshot | ✓ (assumed; user is non-technical but uses Chrome) | latest stable | Edge or Firefox acceptable but loses native PDF.js renderer guarantee. |
| Apple Developer account (for iOS dev client signing) | iOS deploy | ☐ — uncertain | — | Free Apple ID with 7-day re-signing acceptable for spike duration. Paid account ($99/yr) gives 1-year sign. |

**Missing dependencies with no fallback:**
- iPhone 17 Pro Max OS version unconfirmed (recommended: iOS 18.x or newer).
- Non-Pixel Android device unconfirmed (pending user input — see Open Question #1).

**Missing dependencies with fallback:**
- macOS / Xcode → EAS Build (cloud) or borrow Mac for the spike.

## Security Domain

`security_enforcement` is not explicitly set in `.planning/config.json` (treat as enabled). Phase 1's security surface is **minimal** because no live sync paths or user-facing UIs are added — spike code is gated to a debug screen, types and pure functions don't touch security primitives. Still, document the applicable surface:

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes (tus spike uses Supabase Bearer token) | Use Supabase session access token from `@supabase/supabase-js`; refresh proactively if upload duration > token TTL (PITFALLS Integration Gotchas). Don't cache the token in plain SQLite. |
| V3 Session Management | yes (token-bearing upload) | Token lives only in memory during upload; not persisted by tus. SqliteUrlStorage stores the **upload URL and fingerprint** but NOT the auth header (verified — only `metadata`, `uploadUrl`, `creationTime` in ListEntry). |
| V4 Access Control | no (no new RLS / policy work in Phase 1) | — |
| V5 Input Validation | partial — coords helpers clamp inputs to [0, 1] and reject invalid rotations at compile time | Pure-TS validation; no SQL injection surface. |
| V6 Cryptography | no (no new crypto code) | — |
| V9 Communications | yes (tus uploads must be HTTPS) | Endpoint URL `${supabaseUrl}/storage/v1/upload/resumable` — Supabase URL is HTTPS by default. |
| V12 Files & Resources | yes (file uploads from device storage) | Photo path comes from `expo-image-picker` (already in mobile via `expo-camera` proxy); URI scheme is `file://` or `ph://`, not user-controlled. |

### Known Threat Patterns for {RN + tus + Supabase}

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Bearer token logged via `console.log(upload.options.headers)` | Information Disclosure | Never log the upload `options` object as-is; log only `endpoint` and progress. The spike screen's debug overlay must not print the auth header. |
| Resume URL persisted in SQLite then exfiltrated by malware on a rooted device | Information Disclosure | Mobile SQLite is per-app sandbox on iOS; Android less strict. The resume URL is single-use against Supabase + 24h TTL — leak window is bounded. Acceptable for Phase 1 spike; revisit for production hardening. |
| Custom urlStorage SQL injection via fingerprint | Tampering | All SQL queries use parameterized `?` placeholders (verified in skeleton). Fingerprint comes from tus internal generation, not user input. |
| Spike screen left in production build | Elevation of Privilege (debug feature in prod) | Plan must include a "remove spike screen before merging to main" task, OR gate behind `__DEV__`. |

## Metadata

**Confidence breakdown:**
- Coords helper design: HIGH — pure-TS, well-bounded, vitest already in stack, 4-decimal rounding well-documented.
- Typed outbox design: HIGH — discriminated union pattern is idiomatic TS 5.9, exhaustiveness via `assertNever` is the standard recipe.
- Expo prebuild + plugins: HIGH on the documented `app.json` shape and install commands; MEDIUM on whether the specific RN 0.85.2 + config-plugins@13 combo prebuilds without a patch-package wart (only hardware proves this).
- react-native-pdf gesture overlay: HIGH on the constraint (no x/y from `onPageSingleTap`) and the `Gesture.Race()` recipe; MEDIUM on whether Approach A (overlay owns all) or Approach B (overlay owns tap only) wins on hardware — that's literally what the spike resolves.
- tus-js-client + Supabase: HIGH on the urlStorage interface (verified directly from installed d.ts and source), HIGH on the 6 MiB chunk requirement, HIGH on the `removeFingerprintOnSuccess` pattern, HIGH on the RN limitations.
- CONC-01 screenshot: HIGH — pure manual task with clear pass criterion.

**Research date:** 2026-04-25

**Valid until:** 2026-05-25 (30 days for the type-design and coords-math findings; 14 days for the npm-registry version assertions and config-plugins compatibility — RN/Expo move fast enough that those can drift).

## RESEARCH COMPLETE
