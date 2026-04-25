---
phase: 01-foundations-spikes
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - packages/shared/src/coords.ts
  - packages/shared/src/coords.test.ts
  - packages/shared/src/types.ts
  - packages/shared/src/index.ts
autonomous: true
requirements: [FND-01]
must_haves:
  truths:
    - "Web and mobile compute the same canonical PinCoord for the same physical tap on the same page (within 4 decimal places)."
    - "Pages at rotation 0/90/180/270 all round-trip toCanonical(fromCanonical(p)) ≈ p within 1e-4."
    - "Out-of-bounds taps clamp to [0,1] instead of producing negative or >1 fractions."
    - "Node entities everywhere in the codebase use { pageIndex, xPct, yPct } (no x / y)."
  artifacts:
    - path: "packages/shared/src/coords.ts"
      provides: "Pure-TS rotation-aware px↔canonical helpers + PinCoord/PageRotation/PageRect types"
      exports: ["toCanonical", "fromCanonical", "PinCoord", "PageRotation", "PageRect", "ToCanonicalInput", "FromCanonicalInput", "PixelPoint"]
      min_lines: 80
    - path: "packages/shared/src/coords.test.ts"
      provides: "Vitest snapshot + round-trip + edge-case coverage for all four rotations"
      contains: "describe(\"coords helpers\""
      min_lines: 60
    - path: "packages/shared/src/types.ts"
      provides: "Updated Node type with pageIndex/xPct/yPct (no x/y)"
      contains: "pageIndex: number"
    - path: "packages/shared/src/index.ts"
      provides: "Barrel re-export of coords"
      contains: "export * from \"./coords\""
  key_links:
    - from: "packages/shared/src/index.ts"
      to: "packages/shared/src/coords.ts"
      via: "barrel re-export"
      pattern: "export \\* from \"./coords\""
    - from: "packages/shared/src/coords.test.ts"
      to: "packages/shared/src/coords.ts"
      via: "import { toCanonical, fromCanonical, type PageRotation }"
      pattern: "from \"./coords\""
---

<objective>
Lock the load-bearing coordinate contract: a pure-TS helper module in `packages/shared/src/coords.ts` that converts between device pixels and a canonical `{ pageIndex, xPct, yPct }` shape, with first-class rotation handling (0/90/180/270) and 4-decimal rounding at persist time. Replace the legacy `Node.x` / `Node.y` fields with the new shape so every downstream phase (web viewer, mobile capture, sync engine, backfill) consumes a single source of truth. Tests cover all four rotations via snapshots, a 200-iteration round-trip property, and edge-case clamping.

Purpose: FND-01. Web↔mobile pin parity is impossible without this; every later phase imports it. Per D-04 the module is platform-pure (no React/Next/Expo/RN imports).

Output:
- `packages/shared/src/coords.ts` (helpers + types)
- `packages/shared/src/coords.test.ts` (Vitest)
- Modified `packages/shared/src/types.ts` (Node x/y → pageIndex/xPct/yPct)
- Modified `packages/shared/src/index.ts` (re-export)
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
@.planning/codebase/CONVENTIONS.md
@.planning/research/PITFALLS.md
@packages/shared/src/audio.ts
@packages/shared/src/audio.test.ts
@packages/shared/src/types.ts
@packages/shared/src/index.ts

<interfaces>
<!-- Types and conventions the executor must follow. Sourced from existing shared package. -->

From packages/shared/src/audio.ts (Input-object pattern + assert helpers):
```typescript
type BuildAudioRangeInput = { id?: EntityId; walkthroughId: EntityId; /* ... */ };
export function buildAudioRange(input: BuildAudioRangeInput): AudioRange { ... }

function assertTimeline(startMs: number, endMs: number) {
  if (!Number.isInteger(startMs) || !Number.isInteger(endMs)) {
    throw new TypeError("Audio timestamps must be integer milliseconds");
  }
  // ...
}
```

From packages/shared/src/types.ts (current Node — to be modified):
```typescript
export type Node = SyncableEntity & {
  walkthroughId: EntityId;
  floorId: EntityId;
  nodeTypeId: EntityId | null;
  title: string;
  x: number;   // ← REPLACE
  y: number;   // ← REPLACE
};
```

From packages/shared/src/index.ts (current barrel — append two lines):
```typescript
export * from "./audio";
export * from "./notes";
export * from "./naming";
export * from "./storage";
export * from "./sync";
export * from "./types";
// add: export * from "./coords";
```
</interfaces>
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Implement coords.ts (rotation-aware px↔canonical helpers)</name>
  <files>packages/shared/src/coords.ts</files>
  <read_first>
    - packages/shared/src/audio.ts (THE analog file — copy Input-object + assert pattern verbatim, lines 1-71)
    - packages/shared/src/types.ts (confirm zero imports needed from types.ts — coords is fully self-contained)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"Coords helper design" (lines ~154-370 — function signatures, rotation case statement, round4, clampUnit)
    - .planning/phases/01-foundations-spikes/01-PATTERNS.md §"packages/shared/src/coords.ts" (lines ~26-103 — analog mapping + module-purity rule)
    - .planning/research/PITFALLS.md Pitfall 3 (4-decimal rounding mandate, rotation 0/90/180/270 snapshot test mandate)
    - .planning/codebase/CONVENTIONS.md (kebab-case files, camelCase functions, named exports, Input-object pattern, "Shared package: no React/Next/Expo/RN imports")
  </read_first>
  <behavior>
    - toCanonical with rotation=0, pxX=400, pxY=300, pageRect={width:800,height:600}, pageIndex=0 → {pageIndex:0, xPct:0.5, yPct:0.5}
    - toCanonical with rotation=0, pxX=200, pxY=150, pageRect={width:800,height:600}, pageIndex=2 → {pageIndex:2, xPct:0.25, yPct:0.25}
    - toCanonical clamps pxX=-5, pxY=-10 to {xPct:0, yPct:0}
    - toCanonical clamps pxX=9999, pxY=9999 (rect 800×600) to {xPct:1, yPct:1}
    - toCanonical rounds to exactly 4 decimal places (e.g. 0.123456789 → 0.1235)
    - fromCanonical with rotation=0, coord={pageIndex:0,xPct:0.5,yPct:0.5}, pageRect={width:800,height:600} → {pxX:400, pxY:300}
    - For all four rotations (0,90,180,270): fromCanonical then toCanonical returns the original PinCoord (within 1e-4 tolerance)
    - PageRotation literal union 0|90|180|270 — passing rotation:45 fails TypeScript compilation
    - toCanonical throws RangeError when pageRect.width <= 0 or pageRect.height <= 0
  </behavior>
  <action>
Create `packages/shared/src/coords.ts` as a pure-TS module — ZERO imports from React/Next/Expo/RN; ZERO imports from `./types` (this module is fully self-contained). Use the exact function-naming choice **`toCanonical` / `fromCanonical`** (per RESEARCH.md §"Coords helper design" recommendation — D-04 grants discretion; the planner picks Option A so all downstream code consistently calls these names).

File structure (copy verbatim, adjust comments only if needed):

```typescript
// packages/shared/src/coords.ts
// Pure-TS coordinate math shared between web (react-pdf) and mobile (react-native-pdf).
// Module-purity rule (CONVENTIONS.md): no React, Next, Expo, or RN imports.
// Per D-01: xPct/yPct are fractions in [0..1] (NOT 0..100), rounded to 4 decimal places at persist time.
// Per D-03: rotation is a first-class parameter — case statement covers all four valid rotations.
// Per FND-01 / D-04: function names are toCanonical / fromCanonical (REQUIREMENTS.md vocabulary
//   "pxToPagePercent" is a reasonable alternative; "canonical" was chosen for the broader mental model).

export type PageRotation = 0 | 90 | 180 | 270;

export type PageRect = {
  width: number;   // CSS px on web, native points on RN — caller's responsibility
  height: number;
};

export type PinCoord = {
  pageIndex: number;
  xPct: number;    // 0..1, fraction of page width  (NOT 0..100)
  yPct: number;    // 0..1, fraction of page height
};

export type ToCanonicalInput = {
  pageIndex: number;
  pxX: number;     // tap coord relative to page surface top-left, in CSS px or native pt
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

export function toCanonical(input: ToCanonicalInput): PinCoord {
  assertPageRect(input.pageRect);
  // Apply rotation: convert observed (pxX, pxY) on the rotated surface
  // back to the page's NATURAL (rotation=0) frame, then divide by natural width/height.
  const natural = applyRotationForward(
    input.pxX, input.pxY, input.pageRect.width, input.pageRect.height, input.rotation,
  );
  const rawX = natural.x / natural.w;
  const rawY = natural.y / natural.h;
  return {
    pageIndex: input.pageIndex,
    xPct: round4(clampUnit(rawX)),
    yPct: round4(clampUnit(rawY)),
  };
}

export function fromCanonical(input: FromCanonicalInput): PixelPoint {
  assertPageRect(input.pageRect);
  // Compute the natural-frame px first, then apply inverse rotation to get
  // the px on the rotated (visible) surface.
  const natW = input.rotation === 90 || input.rotation === 270
    ? input.pageRect.height
    : input.pageRect.width;
  const natH = input.rotation === 90 || input.rotation === 270
    ? input.pageRect.width
    : input.pageRect.height;
  const nx = input.coord.xPct * natW;
  const ny = input.coord.yPct * natH;
  return applyRotationInverse(nx, ny, natW, natH, input.rotation);
}

// --- Private helpers ---

function applyRotationForward(
  pxX: number, pxY: number, w: number, h: number, rotation: PageRotation,
): { x: number; y: number; w: number; h: number } {
  // Returns coords in the page's "natural" (rotation=0) frame and natural dims.
  switch (rotation) {
    case 0:   return { x: pxX,           y: pxY,           w,    h    };
    case 90:  return { x: pxY,           y: w - pxX,       w: h, h: w };
    case 180: return { x: w - pxX,       y: h - pxY,       w,    h    };
    case 270: return { x: h - pxY,       y: pxX,           w: h, h: w };
  }
}

function applyRotationInverse(
  nx: number, ny: number, natW: number, natH: number, rotation: PageRotation,
): PixelPoint {
  // Inverse of applyRotationForward; returns px on the rotated (visible) surface.
  switch (rotation) {
    case 0:   return { pxX: nx,                pxY: ny                 };
    case 90:  return { pxX: natH - ny,         pxY: nx                 };  // visible w=natH, h=natW
    case 180: return { pxX: natW - nx,         pxY: natH - ny          };
    case 270: return { pxX: ny,                pxY: natW - nx          };
  }
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function clampUnit(n: number): number {
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function assertPageRect(rect: PageRect): void {
  if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) {
    throw new TypeError("pageRect width/height must be finite numbers");
  }
  if (rect.width <= 0 || rect.height <= 0) {
    throw new RangeError("pageRect width/height must be positive");
  }
}
```

Naming consistency: the file uses **`toCanonical` / `fromCanonical`** throughout. Do NOT also export `pxToPagePercent` / `pagePercentToPx` aliases — pick one and stay with it (D-04: "pick one and be consistent").
  </action>
  <verify>
    <automated>cd packages/shared && npx tsc -p tsconfig.json --noEmit 2>&1 | tee /tmp/coords-tsc.log; test ! -s /tmp/coords-tsc.log || (cat /tmp/coords-tsc.log && exit 1)</automated>
  </verify>
  <acceptance_criteria>
    - File `packages/shared/src/coords.ts` exists.
    - File contains `export function toCanonical(` (verbatim string).
    - File contains `export function fromCanonical(` (verbatim string).
    - File contains `export type PageRotation = 0 | 90 | 180 | 270` (verbatim, including the literal union — not `number`).
    - File contains `case 0:`, `case 90:`, `case 180:`, `case 270:` inside the switch on rotation (all four arms present).
    - File contains `Math.round(n * 10_000) / 10_000` (the 4-decimal rounding per D-01).
    - File contains zero imports — `grep -E '^import' packages/shared/src/coords.ts` returns no matches.
    - `cd packages/shared && npx tsc -p tsconfig.json --noEmit` exits 0.
  </acceptance_criteria>
  <done>
    `coords.ts` exists with toCanonical, fromCanonical, PageRotation literal union, PinCoord/PageRect/PixelPoint types, all four rotation cases, 4-decimal rounding, [0,1] clamping, RangeError on degenerate pageRect, zero external imports, TypeScript compiles clean.
  </done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Write coords.test.ts (snapshots × 4 rotations + 200-iter round-trip + edge cases)</name>
  <files>packages/shared/src/coords.test.ts</files>
  <read_first>
    - packages/shared/src/coords.ts (the module just created — confirm exact export names before writing imports)
    - packages/shared/src/audio.test.ts (analog — same Vitest header style, same describe/it pattern)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"Round-trip test pattern" (lines ~252-330 — full skeleton)
    - .planning/phases/01-foundations-spikes/01-PATTERNS.md §"packages/shared/src/coords.test.ts" (analog mapping)
    - .planning/research/PITFALLS.md Pitfall 3 (mandates: snapshot tests for all four rotations + round-trip property)
  </read_first>
  <behavior>
    - 4 rotations × 5 sample taps = 20 snapshot tests, all matching toMatchSnapshot()
    - 4 rotations × 200 random pins = 800 round-trip assertions, each within 1e-4 tolerance on xPct and yPct
    - Edge case: pxX=-5, pxY=-10 (rotation 0, rect 800×600) → exactly {pageIndex:0, xPct:0, yPct:0}
    - Edge case: pxX=9999, pxY=9999 (rotation 0, rect 800×600) → exactly {pageIndex:0, xPct:1, yPct:1}
    - Edge case: rotation:45 fails TypeScript compilation (annotated with @ts-expect-error)
    - Edge case: pageRect.width=0 throws RangeError
  </behavior>
  <action>
Create `packages/shared/src/coords.test.ts` co-located with `coords.ts`. Use Vitest (already in `packages/shared/devDependencies` per package.json line 22). Do NOT add `fast-check` (RESEARCH.md §"Why no fast-check" forbids it; hand-rolled loop is sufficient).

```typescript
import { describe, expect, it } from "vitest";
import { toCanonical, fromCanonical, type PageRotation } from "./coords";

const ROTATIONS: PageRotation[] = [0, 90, 180, 270];

describe("coords helpers", () => {
  describe("rotation snapshots (4 rotations × 5 sample taps)", () => {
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

  describe("round-trip property: fromCanonical ∘ toCanonical ≈ identity", () => {
    const rect = { width: 1024, height: 768 };
    for (const rotation of ROTATIONS) {
      it(`rotation=${rotation}: 200 random pins survive round-trip within 1e-4`, () => {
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
          // toCanonical rounds to 4 decimals; fromCanonical does not.
          // Compare against the rounded original to absorb the one-sided rounding.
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

    it("throws RangeError on zero-width pageRect", () => {
      expect(() =>
        toCanonical({ pageIndex: 0, pxX: 0, pxY: 0, pageRect: { width: 0, height: 600 }, rotation: 0 }),
      ).toThrow(RangeError);
    });

    it("preserves pageIndex through toCanonical", () => {
      const c = toCanonical({ pageIndex: 7, pxX: 100, pxY: 100, pageRect: rect, rotation: 0 });
      expect(c.pageIndex).toBe(7);
    });
  });
});
```

The first run will create `packages/shared/src/__snapshots__/coords.test.ts.snap` with the 20 snapshot values. Commit that snapshot file alongside the test (it IS the locked behavior — Phase 4 should never change these numbers without explicit approval).
  </action>
  <verify>
    <automated>cd packages/shared && npx vitest run coords.test.ts</automated>
  </verify>
  <acceptance_criteria>
    - File `packages/shared/src/coords.test.ts` exists.
    - File imports from `"./coords"` (relative, not `@walkthrough/shared`).
    - File contains `for (const rotation of ROTATIONS)` (verifies the 4-rotation iteration).
    - File contains `for (let i = 0; i < 200; i++)` (verifies the 200-iteration round-trip).
    - File contains `// @ts-expect-error` on the invalid-rotation test.
    - `cd packages/shared && npx vitest run coords.test.ts` exits 0.
    - `packages/shared/src/__snapshots__/coords.test.ts.snap` exists after first run with at least 20 snapshot entries.
  </acceptance_criteria>
  <done>
    Test file exists, all suites pass, 20 snapshots committed under `__snapshots__/`, round-trip property holds for 800 random pins (4 rotations × 200), edge cases verified, vitest exits 0.
  </done>
</task>

<task type="auto">
  <name>Task 3: Swap Node.x/y → pageIndex/xPct/yPct in types.ts; add coords barrel re-export; punt fan-out compile errors with TODOs</name>
  <files>packages/shared/src/types.ts, packages/shared/src/index.ts</files>
  <read_first>
    - packages/shared/src/types.ts (current Node definition at lines 52-59)
    - packages/shared/src/index.ts (current barrel — 6 lines)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md "DO NOT CHANGE" list (must not edit apps/web/src/lib/walkthroughs.ts, apps/mobile/src/storage/localDatabase.ts, apps/web/src/components/, apps/web/src/app/page.tsx, apps/mobile/src/features/capture/CaptureScreen.tsx, supabase/migrations/, apps/web/src/utils/supabase/middleware.ts, apps/web/src/proxy.ts)
    - .planning/phases/01-foundations-spikes/01-PATTERNS.md §"packages/shared/src/types.ts (modify)" (lines ~432-468 — modification + compile-error-fan-out guidance)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md D-02 (no real pin data exists yet — the fixed (50,50) placeholder is the only legacy data; backfill is Phase 6 / CONC-04)
  </read_first>
  <action>
**Step 1 — modify `packages/shared/src/types.ts`:** Replace the existing `Node` type (currently at lines 52-59 with `x: number; y: number`) with the new shape per D-02:

```typescript
export type Node = SyncableEntity & {
  walkthroughId: EntityId;
  floorId: EntityId;
  nodeTypeId: EntityId | null;
  title: string;
  pageIndex: number;
  xPct: number;     // 0..1, fraction of page width  (per D-01; rounded to 4 decimals at persist time by coords.ts)
  yPct: number;     // 0..1, fraction of page height
};
```

Do NOT add `OutboxEntry` to this file — that lives in `outbox.ts` (Plan 02). Do NOT touch `SyncOperation` (lines 125-137); D-07 reserves that for Phase 5.

**Step 2 — modify `packages/shared/src/index.ts`:** Append exactly one new line. The `outbox` re-export is added by Plan 02 — do NOT add it here, this plan only adds coords.

```typescript
export * from "./audio";
export * from "./notes";
export * from "./naming";
export * from "./storage";
export * from "./sync";
export * from "./types";
export * from "./coords";
```

**Step 3 — handle compile-error fan-out:** The Node swap surfaces compile errors in files outside the shared package. Per CONTEXT.md "DO NOT CHANGE" list, the planner punts these with explicit TODO comments rather than starting downstream rewrites.

Run `npm run typecheck` from the repo root and inspect each error. For every file outside `packages/shared/` that fails because of the Node swap, add a single-line `// TODO Phase N: rewire Node x/y → pageIndex/xPct/yPct (FND-01 swap)` comment **above the failing line** (where N is the owning phase per the "DO NOT CHANGE" map: Phase 2 for `apps/web/`, Phase 4 for `apps/mobile/`).

**Bounded escape-hatch policy (WARNING #5 — replaces the previous open-ended language).**

If MORE THAN 5 call sites in a single file fail to compile after the Node-field swap, **halt and escalate to the user** before proceeding. Acceptable Phase-1 punts are exactly these two patterns:

(a) one-line `// TODO Phase N (FND-01 swap):` comment above each failing line, OR
(b) commented-out blocks tagged with `// TODO Phase N (FND-01 swap):`.

**FORBIDDEN punts** — under no circumstance shall the executor:
- Cast through `unknown` to silence Node-shape errors (e.g. `as unknown as { pageIndex: number; xPct: number; yPct: number }`). Such casts erode type safety silently and downstream agents will mistake them for authored intent. The bounded threshold above + escalation path replace the previous "rewrite-or-cast" loophole.
- Use any other type-erosion mechanism (`any`, `unknown`, `@ts-ignore`, `@ts-expect-error` outside the dedicated coords.test.ts negative test) to make a Node-related compile error disappear.
- Edit any file in the CONTEXT.md "DO NOT CHANGE" list to actually port behavior — only add TODO comments / commented-out blocks per (a) and (b).
- Touch `supabase/migrations/` (no schema changes in Phase 1).
- Touch `apps/mobile/src/storage/localDatabase.ts` to migrate the SQLite outbox table.

After punting, `npm run typecheck` MUST exit 0 across all three workspaces. Document every file you added a TODO to in the SUMMARY (so Phase 2 / Phase 4 / Phase 6 planners can find them).
  </action>
  <verify>
    <automated>npm run typecheck 2>&1 | tail -30</automated>
  </verify>
  <acceptance_criteria>
    - `packages/shared/src/types.ts` contains `pageIndex: number;` and `xPct: number;` and `yPct: number;` inside the `Node` type definition.
    - `packages/shared/src/types.ts` does NOT contain `x: number;` or `y: number;` immediately under the Node type (grep for the pattern `\s+x: number;\s*\n\s+y: number;` returns no matches inside the Node declaration block).
    - `packages/shared/src/index.ts` contains the line `export * from "./coords";`.
    - `packages/shared/src/index.ts` does NOT yet contain `export * from "./outbox";` (that line is owned by Plan 02 to avoid Wave-1 file-collision races).
    - `npm run typecheck` exits 0 (the fan-out errors are silenced with TODO comments — verified by `grep -rn "TODO Phase [0-9].*FND-01 swap" apps/` returning at least one match if any compile errors needed punting).
    - `grep -rn "as unknown as.*pageIndex" apps/web apps/mobile` returns NO matches (WARNING #5 ban — type-erosion casts are forbidden as a punt mechanism; if a file would require >5 punts, the executor MUST halt and escalate, not silently cast).
    - `grep -rn "@ts-ignore.*FND-01\|@ts-expect-error.*FND-01" apps/web apps/mobile` returns NO matches (no @ts-* punts for the Node swap).
    - No file in CONTEXT.md "DO NOT CHANGE" list has been modified beyond adding TODO comments or commented-out blocks (no behavior changes, no type-erosion bridges).
  </acceptance_criteria>
  <done>
    Node type uses pageIndex/xPct/yPct, coords barrel export added to index.ts, downstream compile errors punted with `// TODO Phase N (FND-01 swap):` comments (no `as unknown as` casts — bounded escape-hatch policy WARNING #5; >5 failures in any one file = halt + escalate), root `npm run typecheck` exits 0, no DO-NOT-CHANGE files have behavior modifications.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Shared package consumer ↔ coords.ts | Untyped px coords flow in from web/mobile callers; canonical PinCoord flows out to persistence |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-01-01 | Tampering | coords.ts (silent corruption from invalid rotation) | mitigate | `PageRotation` is a literal union `0 \| 90 \| 180 \| 270`; passing 45 fails TypeScript compilation. Test `// @ts-expect-error` proves the compile-time guard exists. |
| T-01-02 | Tampering | coords.ts (degenerate pageRect → NaN/Infinity in xPct) | mitigate | `assertPageRect` throws RangeError on width/height ≤ 0 or non-finite; test asserts the throw. |
| T-01-03 | Tampering | coords.ts (out-of-bounds taps producing xPct < 0 or > 1) | mitigate | `clampUnit` clamps to [0, 1] before rounding; test asserts both clamp directions. |
| T-01-04 | Information Disclosure | coords.ts (PII in pin coords) | accept | Coords carry no PII — they are page-relative fractions; no user identity surface. |
| T-01-05 | Repudiation | Node type swap (silent loss of x/y data) | accept | D-02 documents that no real pin data exists yet (every legacy node is the (50,50) placeholder). Phase 6 / CONC-04 owns the SQL backfill that zeroes legacy placeholders. |
</threat_model>

<verification>
- `cd packages/shared && npx vitest run coords.test.ts` exits 0 with all suites green.
- `npm run typecheck` (root) exits 0 across web + mobile + shared workspaces.
- `grep -E '^import' packages/shared/src/coords.ts` returns no matches (module purity confirmed).
- `packages/shared/src/__snapshots__/coords.test.ts.snap` exists and is checked into git.
- No file in CONTEXT.md "DO NOT CHANGE" list has been modified (other than TODO comments / type bridges).
</verification>

<success_criteria>
- coords.ts exists with `toCanonical`, `fromCanonical`, and `PageRotation = 0 | 90 | 180 | 270`.
- All four rotations are tested via snapshots (20 entries in the .snap file).
- Round-trip property holds for 200 random pins per rotation within 1e-4.
- Out-of-bounds taps clamp to [0, 1].
- Node type uses `pageIndex` / `xPct` / `yPct` (no x / y).
- Barrel re-export added in `index.ts`.
- Root `npm run typecheck` exits 0.
</success_criteria>

<output>
After completion, create `.planning/phases/01-foundations-spikes/01-01-SUMMARY.md` documenting:
- Final function-naming choice (`toCanonical` / `fromCanonical`)
- The exact list of files outside `packages/shared/` where `// TODO Phase N (FND-01 swap):` comments were added (so Phase 2, 4, 6 planners can find them)
- Whether any DO-NOT-CHANGE file required a type-bridge cast (and which one)
- Snapshot file path and entry count
</output>
