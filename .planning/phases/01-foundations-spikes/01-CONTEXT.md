# Phase 1: Foundations & Spikes - Context

**Gathered:** 2026-04-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Lock the load-bearing contracts every later phase leans on (shared coordinate math + typed offline outbox), prove the two riskiest mobile bets on real hardware (transparent gesture overlay on `react-native-pdf` + `tus-js-client` resumable upload with custom SQLite urlStorage), and visually confirm the legacy walkthrough detail page's PDF preview still works before Phase 2 deletes that page. New UI, mobile pin behavior, sync engine, and audio lifecycle are all explicitly out of scope — those phases consume what Phase 1 produces.

</domain>

<decisions>
## Implementation Decisions

### Coordinate contract (FND-01)

- **D-01:** Persisted coordinate shape is `{ pageIndex: number, xPct: number, yPct: number }` where `xPct` and `yPct` are **fractions in 0–1** (not 0–100). The field name `xPct` stays for consistency with REQUIREMENTS.md but is read as "fraction of page width / height." Rounded to 4 decimal places at persist time (PITFALLS #3).
- **D-02:** Existing `Node.x` / `Node.y` fields in `packages/shared/src/types.ts` are **replaced** with `pageIndex` + `xPct` + `yPct`. No real pin data exists yet (every legacy node is the fixed `(50,50)` placeholder), so nothing is lost. The matching SQL backfill / placeholder zero-out lands in Phase 6 (CONC-04).
- **D-03:** Rotation is a **first-class parameter** from day one. Helper functions take a `rotation` argument (0 / 90 / 180 / 270). Snapshot tests cover all four rotations plus a `toCanonical(fromCanonical(p)) === p` round-trip property test.
- **D-04:** Helpers live in `packages/shared/src/coords.ts` as **pure functions**, no Supabase / DOM / RN imports. Two functions: one for px → canonical, one for canonical → px. Naming is planner's discretion (e.g. `toCanonical` / `fromCanonical` per PITFALLS #3, or `pxToPagePercent` / `pagePercentToPx` per REQUIREMENTS.md FND-01 — just be consistent and exported through `index.ts`).

### Typed outbox (FND-02)

- **D-05:** Outbox entries are modeled as a **discriminated union** keyed on `(entity × operation)`. Every variant has its own typed payload — no `payload: unknown`. Exported from `packages/shared/src/outbox.ts`.
- **D-06:** v1 covers **all entities the milestone touches**: Walkthrough, Floor, FloorAsset, Node, NoteBlock, MediaAsset, AudioRecording, AudioRange. Out: AnnotationStroke, Template, NodeType (these are v2 per REQUIREMENTS.md).
- **D-07:** Phase 1 ships **types + unit tests only**. The mobile `localDatabase.ts` outbox table and `syncQueue.ts` keep using the existing untyped `SyncOperation` for now. Phase 5 (sync engine upgrade) does the wiring. This keeps Phase 1 from touching live sync paths.
- **D-08:** Each variant carries a top-level `version: number` field (not buried inside payload), so version-aware upsert logic in Phase 5 reads it without unwrapping.

### Spike execution (FND-03 + FND-04)

- **D-09:** Both spikes run on **iPhone 17 Pro Max + a non-Pixel Android** (Samsung / Xiaomi / OnePlus — exact device TBD; see Specific Ideas). Phase 4 / Phase 6 require this combo anyway, so Phase 1 doesn't dodge the work.
- **D-10:** Test flow is a **step-by-step checklist** the planner writes, the user walks through on hardware, reporting per-step pass/fail. No on-device test runner (Maestro / Detox is overkill for two one-off spikes).
- **D-11:** Pass artifact is a **notes file + key screenshots** under `.planning/phases/01-foundations-spikes/`. One pass/fail line per scenario, device + OS version recorded, 3–5 screenshots at moments that matter (pin lands where finger touched, upload progress bar after force-kill resume).
- **D-12:** Fail policy is a **hard block + redesign discussion**. Phase 1 does not close until both spikes are green. A failed spike triggers an explicit redesign decision (e.g. for FND-03: WebView-PDF + JS overlay; for FND-04: drop resumable, use chunked re-upload with fingerprint). Phase 4 / Phase 5 cannot start.

### Phase 1 closing scope

- **D-13:** Spike code is **production-bound from day one**. The gesture overlay code lands in `apps/mobile/src/features/capture/` (the path Phase 4 will extend), and the custom tus `urlStorage` helper lands in `apps/mobile/src/sync/resumableUpload.ts` (which already exists as a reserved stub). Once green, Phase 4 / Phase 5 just import.
- **D-14:** Phase 1 also does the **Expo dev client + config-plugins prebuild** (`@config-plugins/react-native-pdf@13.0.0`, `@config-plugins/react-native-blob-util@13.0.0`, `expo-audio` plugin). The spikes can't run without this and Phase 4 needs it anyway.
- **D-15:** CONC-01 (legacy PDF visual confirm) = **one screenshot in Chrome** of the existing `/walkthroughs/[id]` page rendering a PDF, saved to the phase folder. Two-minute task; matches the "demo without embarrassment" bar.
- **D-16:** Build order is **contracts first, spikes second**. Land `coords.ts` + `outbox.ts` (with tests) first, then run the two spikes — spikes can use the typed outbox to write their own entries, which sanity-checks the type design.

### Claude's Discretion

- Exact function names in `coords.ts` (`toCanonical` / `fromCanonical` vs `pxToPagePercent` / `pagePercentToPx`) — pick one, be consistent, export through `index.ts`.
- Internal helper structure within `coords.ts` (rotation matrix, page-rect type).
- Test file layout (`coords.test.ts` next to source, snapshot vs in-line expectations).
- Spike checklist phrasing and screenshot scenarios — concrete enough to follow, not so verbose the user gives up.
- Whether the typed outbox uses class-based variants, plain objects, or `zod` schemas (no `zod` is in the stack today; don't add one for this).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase scope & locked decisions
- `.planning/PROJECT.md` — Milestone scope, key decisions table (native PDF on both, coord shape, single-popup default).
- `.planning/REQUIREMENTS.md` §FND-01..04, §CONC-01 — Acceptance criteria for Phase 1's five requirements.
- `.planning/ROADMAP.md` Phase 1 — Goal + four success criteria.

### Pitfalls (load-bearing for Phase 1)
- `.planning/research/PITFALLS.md` Pitfall 2 — `react-native-pdf` gesture conflicts; mandate of `Gesture.Race()` and the no-`ScrollView`-wrap rule.
- `.planning/research/PITFALLS.md` Pitfall 3 — Coordinate drift web↔mobile; the `toCanonical` / `fromCanonical` function shape and rotation 0/90/180/270 snapshot tests come from here.
- `.planning/research/PITFALLS.md` Pitfall 8 — `tus-js-client` cross-session resume gap; mandates 6MB chunk size, custom SQLite `urlStorage`, `removeFingerprintOnSuccess: true`.

### Stack (Phase 1 has to install / configure these)
- `.planning/research/STACK.md` §"Core Technologies" — `react-native-pdf@7.0.4`, `react-native-blob-util@0.24.7`, `tus-js-client@4.3.1`, gesture-handler / reanimated versions.
- `.planning/research/STACK.md` §"Coordinate system — opinionated decision" — Locks the page-percentage rationale.
- `.planning/research/STACK.md` §"Installation" — The exact `npx expo install` invocation and the `app.json` `plugins` block.
- `.planning/research/STACK.md` §"What NOT to Use" — `react-native-pdf 6.x` blocked, `expo-av` removed, pixel coords forbidden.

### Codebase context
- `.planning/codebase/STRUCTURE.md` — Where new code lands (`packages/shared/src/coords.ts`, `packages/shared/src/outbox.ts`, `apps/mobile/src/features/capture/`, `apps/mobile/src/sync/resumableUpload.ts`).
- `.planning/codebase/CONVENTIONS.md` — Naming (kebab-case files, camelCase fns, `*Input` types), module rules (shared package: no React/Next/Expo imports).
- `.planning/codebase/CONCERNS.md` — Pre-existing `(50,50)` placeholder pin debt that D-02's type swap interacts with.
- `apps/web/src/app/walkthroughs/[id]/page.tsx` — CONC-01 target. Open this in Chrome, screenshot the PDF preview, save to phase folder. **Do not modify.**
- `packages/shared/src/types.ts` — Existing `Node`, `SyncableEntity`, `SyncOperation` types — D-02 modifies `Node`, D-05 adds the new `OutboxEntry` union.

### Framework guidance (Next 16 reminder)
- `AGENTS.md` — Mandate to read Next 16 docs before web code; not load-bearing for Phase 1 (no web code lands except the CONC-01 visual check) but applies if any web work creeps in.

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable assets
- `packages/shared/src/sync.ts` — Existing `resolveIncomingEntity` + `EntitySnapshot` types model versioned upserts; the typed outbox `version` field (D-08) lines up with this so Phase 5 inherits a consistent shape.
- `packages/shared/src/types.ts` — `SyncableEntity`, `EntityId`, `IsoTimestamp` already exist; the new `OutboxEntry` union should reuse them, not redefine.
- `apps/mobile/src/sync/resumableUpload.ts` — Reserved stub file. D-13 lands the real custom-urlStorage helper here.
- `apps/mobile/src/storage/localDatabase.ts` — Already has an outbox table and CRUD; **not modified by Phase 1** (D-07).

### Established patterns
- Shared package is platform-pure: no React, Next, Expo, or RN imports. `coords.ts` and `outbox.ts` MUST follow this.
- Functions take an Input object: `function foo(input: FooInput): FooOutput`. Apply to coords helpers.
- Tests live next to source (`coords.test.ts`, `outbox.test.ts`) using Vitest.
- Field naming: camelCase in TypeScript, snake_case in DB. Outbox payloads keep camelCase since they're not directly persisted as columns.

### Integration points
- `packages/shared/src/index.ts` re-exports every shared module; new files must be added here.
- `Node` type in `types.ts` is consumed by `apps/web/src/lib/walkthroughs.ts` and `apps/mobile/src/storage/localDatabase.ts` — D-02's swap of `x/y → pageIndex/xPct/yPct` will surface compile errors at those call sites that the planner has to address (or punt to Phase 3 / Phase 4 with explicit `// TODO` comments and the migration locked behind a flag).
- `app.json` (mobile Expo config) gains the three config plugins per STACK.md §Installation; Phase 1's prebuild step rewrites `ios/` and `android/` native folders.

</code_context>

<specifics>
## Specific Ideas

- iPhone target: **iPhone 17 Pro Max** (user's primary device).
- Android target: **non-Pixel, exact device TBD** — captured as a TODO that resolves before Phase 1 execution starts. Acceptable choices per AUD-06: Samsung (Galaxy S-series) or Xiaomi. OnePlus also fine.
- Spike artifact location convention: `.planning/phases/01-foundations-spikes/spike-results/` — one subfolder per spike (`gesture-overlay/`, `tus-resumable/`), each holding `RESULTS.md` + screenshots.
- "Demo without embarrassment" is the bar — not "ready for paying customers." Don't gold-plate spike artifacts or test scripts.

</specifics>

<pending_user_input>
## Pending User Input

- **Android device model** — must be resolved before Phase 1 execution starts. Plan should include this as an explicit "wait state" task before scheduling FND-03 / FND-04 on Android.

</pending_user_input>

## Acceptance Criteria

- **Given** a coords helper round-trip test with rotation 0 / 90 / 180 / 270, **when** Vitest runs the suite, **then** every fixture passes and `toCanonical(fromCanonical(p)) === p` holds within 4 decimal places.
- **Given** a typed outbox entry of every covered variant (Walkthrough, Floor, FloorAsset, Node, NoteBlock, MediaAsset, AudioRecording, AudioRange × insert/update/delete/upload), **when** the unit suite runs, **then** TypeScript compiles, exhaustive-switch tests catch a missing case, and serialized payloads round-trip through `JSON.parse(JSON.stringify(entry))` unchanged.
- **Given** the Expo dev client built with `@config-plugins/react-native-pdf@13.0.0` + `@config-plugins/react-native-blob-util@13.0.0`, **when** the user runs the gesture overlay spike on iPhone 17 Pro Max, **then** a tap places a pin within ±2 CSS px of the touch point at default zoom, pinch-to-zoom does not fire `Gesture.Tap`, and pan does not fire `Gesture.Tap`.
- **Given** the same spike on the non-Pixel Android device, **when** the user repeats the gesture matrix, **then** results match the iPhone within tolerance and no `PinchGestureHandler is deprecated` warnings appear.
- **Given** a ~10 MB photo upload from the iPhone, **when** the user force-kills the app at >50% progress and reopens, **then** the upload resumes within one chunk of where it stopped, the chunk size on the wire is exactly 6 MB, and Supabase Storage holds exactly one final object after completion.
- **Given** the legacy `/walkthroughs/[id]` page, **when** the user opens it in Chrome and loads an existing walkthrough with a PDF asset, **then** the PDF preview renders and a screenshot is saved to the phase folder.
- **Given** any spike that fails on hardware, **when** the planner reviews results, **then** Phase 1 stays open and a redesign decision is captured before Phase 2/4/5 plans are written.

## DO NOT CHANGE

- `apps/web/src/app/walkthroughs/[id]/page.tsx` — Legacy detail page. CONC-01 only opens it in a browser; Phase 2 replaces it. Editing in Phase 1 risks breaking the very preview we're confirming.
- `apps/mobile/src/storage/localDatabase.ts` — Existing outbox table + CRUD. D-07 keeps wiring out of scope; Phase 5 owns the swap.
- `apps/mobile/src/sync/syncQueue.ts` — Same reason as localDatabase.ts.
- `supabase/migrations/` — No DB schema changes in Phase 1. Version-column backfill + (50,50) zero-out is CONC-04 in Phase 6.
- `apps/web/src/components/`, `apps/web/src/app/page.tsx`, `apps/web/src/lib/walkthroughs.ts` — Web viewer rebuild is Phase 2. The `Node` type swap (D-02) will surface compile errors here; planner punts those with explicit `// TODO Phase 2/3` comments rather than starting the rebuild.
- `apps/mobile/src/features/capture/CaptureScreen.tsx` — Existing placeholder canvas. Phase 4 rewrites it. Phase 1 only adds the new gesture overlay file alongside; it does not edit the screen wiring.
- `apps/web/src/utils/supabase/middleware.ts`, `apps/web/src/proxy.ts` — Next 16 session-refresh path. Off-limits this phase.

<deferred>
## Deferred Ideas

- Wiring the typed outbox into mobile's live sync path → Phase 5.
- SQL backfill setting `version = 1` and zeroing legacy `(50,50)` pins → Phase 6 (CONC-04).
- AnnotationStroke / Template / NodeType outbox variants → v2 milestone.
- Multi-browser legacy preview confirmation (Safari / Firefox) → not pursued; internal demo only.
- Automated on-device test runner (Maestro / Detox) → out of scope; manual checklist is sufficient.

</deferred>

---

*Phase: 01-foundations-spikes*
*Context gathered: 2026-04-25*
