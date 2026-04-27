---
id: 02-04
title: Viewer — WalkthroughViewer + top bar (inline title + saved indicator + share modal) + floor rail + toolbar + zoom + PDF/image/HEIC renderers + walkthroughs/[id]/page.tsx rewrite
phase: 02
plan: 04
type: execute
wave: 3
depends_on: [02-01, 02-02, 02-03]
files_modified:
  - apps/web/src/lib/walkthroughs.ts
  - apps/web/src/app/actions.ts
  - apps/web/src/app/actions.test.ts
  - apps/web/src/app/walkthroughs/[id]/page.tsx
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
  - apps/web/src/components/viewer/viewer-top-bar.tsx
  - apps/web/src/components/viewer/inline-title.tsx
  - apps/web/src/components/viewer/saved-indicator.tsx
  - apps/web/src/components/viewer/floor-rail.tsx
  - apps/web/src/components/viewer/viewer-toolbar.tsx
  - apps/web/src/components/viewer/zoom-controls.tsx
  - apps/web/src/components/viewer/pdf-renderer.tsx
  - apps/web/src/components/viewer/image-renderer.tsx
  - apps/web/src/components/viewer/heic-renderer.tsx
  - apps/web/src/components/viewer/share-modal.tsx
  - apps/web/src/components/viewer/asset-canvas.tsx
autonomous: true
requirements:
  - VIEW-01
  - VIEW-02
  - VIEW-03
  - VIEW-04
  - VIEW-05
  - VIEW-06
  - VIEW-07
  - VIEW-08
  - VIEW-09
  - SAVE-01
  - SAVE-02
  - FMT-03
must_haves:
  truths:
    - "Visiting /walkthroughs/<id> while authed renders the dark-theme viewer (top bar + floor rail + floating toolbar + zoom controls + canvas) — the legacy form-style page is gone."
    - "PDF assets render via react-pdf as continuous-scroll pages; the floor rail shows one entry per PDF page (FMT-03 / D-11)."
    - "PNG and JPG assets render via <img> with `unoptimized` semantics; one floor-rail entry each."
    - "HEIC assets render via dynamic import('heic-decode') inside useEffect — the decoder code is in a separate chunk, not in the main bundle."
    - "Clicking the title turns it into an input; blurring or pressing Enter saves via renameWalkthroughAction Server Action and the meta line shows `saved just now` then ages to `saved {N} min ago` (SAVE-01 + SAVE-02)."
    - "Clicking a thumbnail in the floor rail scrolls the canvas to that page (anchor scrollIntoView)."
    - "Zoom controls (+, -, fit-page, fit-width) update the react-pdf <Page scale={...}> prop. fit-page sets scale=1.0; fit-width sets scale=1.5 — these are sensible Phase 2 defaults. True container-aware fit math is deferred to Phase 3 (tracked in 02-PLAN-05 ## Concerns + Deferrals). VIEW-09 acceptance is satisfied at the button-level; the user-perceived \"fit\" is approximate. Plus/minus increments operate as specified (0.25 step, clamped to [0.25, 4])."
    - "The floating toolbar shows all 7 buttons (select/pan, place node, notes, pen, highlighter, photo, video); the place-node mode banner ships but Phase 3 wires the activation."
    - "Clicking Share opens a modal with invite-by-email (existing inviteViewerAction) AND copy read-only link (generateReadOnlyShareLinkAction)."
    - "Recording dot is hidden in Phase 2 (D-14) — no placeholder, no grey dead UI element."
    - "There is NO Done button and NO back arrow (D-04)."
    - "On rename success, the tab shell updates the tab pill name via the `walkthrough.renamed` window event."
  artifacts:
    - path: "apps/web/src/app/walkthroughs/[id]/page.tsx"
      provides: "Thin RSC: requireUser → getWalkthroughDetails → renders <WalkthroughViewer initialData={...} />"
      contains: "WalkthroughViewer"
    - path: "apps/web/src/components/viewer/walkthrough-viewer.tsx"
      provides: "Top-level Client Component composing top bar + rail + toolbar + zoom + canvas; owns toolbar/zoom/scroll state"
      contains: "data-testid=\"walkthrough-viewer\""
    - path: "apps/web/src/components/viewer/viewer-top-bar.tsx"
      provides: "Top bar: title + meta line + Share button"
      contains: "data-testid=\"viewer-top-bar\""
    - path: "apps/web/src/components/viewer/inline-title.tsx"
      provides: "Click-to-edit title + onBlur/Enter saves via renameWalkthroughAction"
      contains: "data-testid=\"inline-title\""
    - path: "apps/web/src/components/viewer/saved-indicator.tsx"
      provides: "30s-tick relative time using Intl.RelativeTimeFormat"
      contains: "data-testid=\"saved-indicator\""
    - path: "apps/web/src/components/viewer/floor-rail.tsx"
      provides: "Left rail with FLOORS header + one entry per page (PDF) or per asset (image)"
      contains: "data-testid=\"floor-rail\""
    - path: "apps/web/src/components/viewer/viewer-toolbar.tsx"
      provides: "Floating left-positioned 7-button toolbar"
      contains: "data-testid=\"viewer-toolbar\""
    - path: "apps/web/src/components/viewer/zoom-controls.tsx"
      provides: "Floating bottom-right zoom widget"
      contains: "data-testid=\"zoom-controls\""
    - path: "apps/web/src/components/viewer/pdf-renderer.tsx"
      provides: "react-pdf <Document><Page/></Document> with workerSrc=/pdf.worker.min.mjs in same module"
      contains: "GlobalWorkerOptions.workerSrc"
    - path: "apps/web/src/components/viewer/image-renderer.tsx"
      provides: "<img unoptimized> for png/jpeg; delegates to HeicRenderer for heic"
      contains: "data-testid=\"image-renderer\""
    - path: "apps/web/src/components/viewer/heic-renderer.tsx"
      provides: "Dynamic import('heic-decode') inside useEffect → blob URL → <img>"
      contains: "await import(\"heic-decode\")"
    - path: "apps/web/src/components/viewer/share-modal.tsx"
      provides: "Native <dialog> with invite-by-email form + Copy link button"
      contains: "data-testid=\"share-modal\""
    - path: "apps/web/src/components/viewer/asset-canvas.tsx"
      provides: "Per-floor canvas wrapper that switches between PDF/Image/HEIC by format"
      contains: "data-testid=\"asset-canvas\""
  key_links:
    - from: "apps/web/src/components/viewer/pdf-renderer.tsx"
      to: "apps/web/public/pdf.worker.min.mjs"
      via: "pdfjs.GlobalWorkerOptions.workerSrc = \"/pdf.worker.min.mjs\""
      pattern: "GlobalWorkerOptions.workerSrc.*\\/pdf.worker.min.mjs"
    - from: "apps/web/src/components/viewer/walkthrough-viewer.tsx"
      to: "apps/web/src/components/viewer/pdf-renderer.tsx"
      via: "next/dynamic with ssr: false"
      pattern: "dynamic.*pdf-renderer.*ssr: false"
    - from: "apps/web/src/components/viewer/heic-renderer.tsx"
      to: "heic-decode npm package"
      via: "await import(\"heic-decode\") inside useEffect"
      pattern: "await import.*heic-decode"
    - from: "apps/web/src/components/viewer/inline-title.tsx"
      to: "apps/web/src/app/actions.ts (renameWalkthroughAction)"
      via: "useTransition + Server Action call + window.dispatchEvent('walkthrough.renamed')"
      pattern: "renameWalkthroughAction"
    - from: "apps/web/src/components/viewer/share-modal.tsx"
      to: "apps/web/src/app/actions.ts (inviteViewerAction + generateReadOnlyShareLinkAction)"
      via: "<form action={inviteViewerAction}> + button onClick → generateReadOnlyShareLinkAction"
      pattern: "inviteViewerAction|generateReadOnlyShareLinkAction"
    - from: "apps/web/src/app/walkthroughs/[id]/page.tsx"
      to: "apps/web/src/components/viewer/walkthrough-viewer.tsx"
      via: "dynamic({ ssr: false }) import — viewer is client-only"
      pattern: "dynamic.*walkthrough-viewer"
user_setup: []
---

<objective>
Replace the legacy form-style `apps/web/src/app/walkthroughs/[id]/page.tsx` with the real viewer (UI-SPEC walkthrough screen): tab-shell-aware, dark-theme, react-pdf-rendering, continuous-scroll, click-thumbnail-to-jump, four zoom modes, floating toolbar, inline-editable title, saved-Xm-ago indicator, share modal. Plus the format support payoff: PDF (single + multi-page where each page is a floor entry), PNG, JPG, HEIC (lazy decode).

This plan delivers 9 of the 16 phase requirements (VIEW-01 through VIEW-09 + SAVE-01 + SAVE-02 + FMT-03) and ships the half of FMT-01/02/04 that's about RENDERING the uploaded format (the upload half landed in Plan 02).

**Critical structural constraints from RESEARCH.md and AGENTS.md:**

1. **react-pdf must be wrapped in `next/dynamic({ ssr: false })`** — the legacy file shows the failure-mode pattern (iframe`src="signed-url#toolbar=1"`); the new viewer uses `<Document>` + `<Page>` per RESEARCH.md Pattern 2. SSR off is non-negotiable (Pitfall 4).
2. **`pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'` MUST be in the same module as `<Document>` mount** — this is Pitfall 2 (module execution order). It goes in `pdf-renderer.tsx`, NOT in any shared init file.
3. **HEIC decode via `await import('heic-decode')` INSIDE `useEffect`** — static `import` would bundle the WASM (~3MB) into the entry chunk. This is Pitfall 5. The Plan 05 acceptance grep verifies the chunk-split via `find apps/web/.next/static/chunks`.
4. **Inline title uses a NEW `renameWalkthroughAction` Server Action** — NOT the legacy `updateWalkthroughDetailsAction`. The legacy redirects on success which would round-trip the URL; the new action returns `{ ok: boolean, reason?: string }` per RESEARCH.md inline-title pattern (line 217-218 of PATTERNS.md). On success, dispatches `walkthrough.renamed` so Plan 03's tab shell updates the tab pill.
5. **Multi-page PDF = multi-floor at-render-time** — RESEARCH.md §Q8 + Pitfall 7. The DB stays single-floor-per-PDF. The rail derives N entries from `pdf.numPages` (provided by `react-pdf`'s `onLoadSuccess` callback).
6. **AGENTS.md mandate** — read `node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md` BEFORE writing the dynamic-import wrappers; do not assume training-data Next.js syntax.
7. **`node.x` / `node.y` references in the legacy `walkthroughs.ts` and the legacy detail page** — Phase 1 D-02 swapped the TS Node entity to `pageIndex/xPct/yPct` BUT the live DB still has `x/y` columns (Phase 6 CONC-04 will swap the DB). The `NodeRecord` type stays as `x,y` for Phase 2 — pin overlays don't ship until Phase 3 anyway. The Floor Rail's "node count" badge uses `walkthrough.nodes.filter(n => n.floor_id === floor.id).length` — no per-page filtering in Phase 2 (Phase 3 adds page-aware filtering once pin coordinates are migrated).

Output: 13 new viewer files + 2 modified files (`walkthroughs.ts`, `actions.ts`) + 1 RSC rewrite (`walkthroughs/[id]/page.tsx`).
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/REQUIREMENTS.md
@.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md
@.planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md
@.planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md
@.planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md
@.planning/phases/02-web-viewer-shell-format-support/02-01-SUMMARY.md
@.planning/phases/02-web-viewer-shell-format-support/02-02-SUMMARY.md
@.planning/phases/02-web-viewer-shell-format-support/02-03-SUMMARY.md
@AGENTS.md
@CLAUDE.md
@apps/web/src/app/actions.ts
@apps/web/src/app/walkthroughs/[id]/page.tsx
@apps/web/src/lib/walkthroughs.ts
@apps/web/src/lib/floor-assets.ts
@apps/web/src/utils/supabase/server.ts
@docs/mockups/walkthrough-screen.html

<interfaces>
<!-- Contracts this plan creates and Plan 05 (acceptance) verifies. -->

From apps/web/src/lib/walkthroughs.ts (existing — minimal changes this plan):
```typescript
export type FloorRecord = {
  id: string;
  name: string;
  level_index: number;
  active_asset_id: string | null;
  floor_assets: FloorAssetRecord[];
};
export type FloorAssetRecord = {
  id: string;
  kind: string;
  format: string;  // 'pdf' | 'png' | 'jpeg' | 'webp' | 'heic' (Plan 01 widened)
  storage_path: string;
  original_filename: string;
  width: number | null;
  height: number | null;
  signedUrl?: string | null;
};
export type WalkthroughDetails = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  owner_id: string;
  floors: FloorRecord[];
  shares: ShareRecord[];
  nodes: NodeRecord[];
  mediaAssets: MediaRecord[];
  notes: NoteRecord[];
  audioRecordings: AudioRecordingRecord[];
};
export async function getWalkthroughDetails(id: string): Promise<WalkthroughDetails | null>;
```

This plan does NOT modify `NodeRecord` (still `{ id, floor_id, title, x, y, updated_at }`) — the live DB still has `x,y`. Phase 6 CONC-04 swaps both.

From apps/web/src/app/actions.ts (NEW export — this plan adds):
```typescript
export type RenameWalkthroughResult = { ok: true; updatedAt: string } | { ok: false; reason: string };
export async function renameWalkthroughAction(input: {
  walkthroughId: string;
  name: string;
}): Promise<RenameWalkthroughResult>;
```

This is parallel to the existing form-driven `updateWalkthroughDetailsAction` (which redirects). The new one returns a result object — used by `<InlineTitle>` for optimistic-with-rollback UX.

From apps/web/src/components/viewer/walkthrough-viewer.tsx (NEW):
```typescript
export type WalkthroughViewerProps = {
  initialData: import("@/lib/walkthroughs").WalkthroughDetails;
};
export function WalkthroughViewer(props: WalkthroughViewerProps): JSX.Element;
```

Internal state shape (informational; not exported):
```typescript
type ViewerState = {
  zoomMode: "custom" | "fit-page" | "fit-width";
  scale: number;       // when zoomMode === "custom"; otherwise computed from container size
  activeTool: "select" | "place-node" | "notes" | "pen" | "highlighter" | "photo" | "video";
  pdfPageCount: Record<string, number>;  // floorId → page count (for multi-page PDFs)
  savedAt: number | null;  // Date.now() epoch of last successful auto-save
  pendingName: string | null;
  shareModalOpen: boolean;
};
```

The `pdfPageCount` map is populated when each `<PdfRenderer>` calls `onPagesLoaded(floorId, count)`. The `<FloorRail>` reads this map to derive the per-page entries.

From apps/web/src/components/viewer/pdf-renderer.tsx:
```typescript
type Props = {
  signedUrl: string;
  scale: number;
  onPagesLoaded: (pageCount: number) => void;
};
export function PdfRenderer(props: Props): JSX.Element;
```

From apps/web/src/components/viewer/heic-renderer.tsx:
```typescript
type Props = { signedUrl: string; alt: string };
export function HeicRenderer(props: Props): JSX.Element;
```

From apps/web/src/components/viewer/inline-title.tsx:
```typescript
type Props = {
  walkthroughId: string;
  initialName: string;
  onSaved: (newName: string, savedAt: number) => void;
  onError: (reason: string) => void;
};
export function InlineTitle(props: Props): JSX.Element;
```

After successful save, dispatches `window.dispatchEvent(new CustomEvent('walkthrough.renamed', { detail: { walkthroughId, name } }))` so Plan 03's tab shell updates the cached tab pill name.

From apps/web/src/components/viewer/saved-indicator.tsx:
```typescript
type Props = { savedAt: number | null };
export function SavedIndicator(props: Props): JSX.Element;
```

Threshold ladder: <5s → "saved just now"; <60s → "saved just now" (UI-SPEC collapse); 1-59min → "saved {N} min ago"; 1-23hr → "saved {N} hr ago"; ≥1day → "saved {N} day ago" / "saved {N} days ago".

From apps/web/src/components/viewer/share-modal.tsx:
```typescript
type Props = {
  walkthroughId: string;
  open: boolean;
  onClose: () => void;
};
export function ShareModal(props: Props): JSX.Element;
```

Uses the native `<dialog>` element + `useRef`/`showModal()` pattern (RESEARCH.md "Don't Hand-Roll" → Modal row).
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Add renameWalkthroughAction to actions.ts + write inline-title.tsx, saved-indicator.tsx, viewer-top-bar.tsx, share-modal.tsx</name>
  <files>apps/web/src/app/actions.ts, apps/web/src/app/actions.test.ts, apps/web/src/components/viewer/inline-title.tsx, apps/web/src/components/viewer/saved-indicator.tsx, apps/web/src/components/viewer/viewer-top-bar.tsx, apps/web/src/components/viewer/share-modal.tsx</files>
  <read_first>
    - apps/web/src/app/actions.ts (the file Plan 02 just modified — confirm `updateWalkthroughDetailsAction`, `inviteViewerAction`, `generateReadOnlyShareLinkAction` exist)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Code Examples Operation 2" lines 858-916 (full inline-title reference) and §"Code Examples Operation 3" lines 921-942 (saved-indicator reference)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Q7. Auto-save mechanics" lines 1082-1091 (no debounce on title; useTransition; 30s tick)
    - .planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md §"apps/web/src/components/viewer/inline-title.tsx" + §"apps/web/src/components/viewer/share-modal.tsx" + §"apps/web/src/components/viewer/saved-indicator.tsx"
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Top bar (walkthrough viewer)" copy table (verbatim copy: "saved just now", "saved {N} min ago", "saved {N} hr ago", "saved {N} day(s) ago", "saving…", "couldn't save — Retry", "Untitled walkthrough", "Share", recording dot HIDDEN)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Share modal" copy table (verbatim modal title, section headings, button copy, success messages, error copy, aria-labels)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Inline-editable title" interaction state table (idle/hover/editing/saving/save-failed)
    - .planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md D-12 (inline-editable title — no pencil icon, no settings menu), D-13 (Share modal with invite + copy link), D-14 (recording dot HIDDEN — no placeholder)
  </read_first>
  <action>
    **Step 1 — Add `renameWalkthroughAction` to `apps/web/src/app/actions.ts`.**

    Append after the existing exports. Use Edit tool to insert before the end of the file:

    ```typescript
    export type RenameWalkthroughResult =
      | { ok: true; updatedAt: string }
      | { ok: false; reason: string };

    export async function renameWalkthroughAction(input: {
      walkthroughId: string;
      name: string;
    }): Promise<RenameWalkthroughResult> {
      const user = await requireUser();
      const supabase = await createClient();

      const trimmed = input.name.trim();
      if (!trimmed) {
        return { ok: false, reason: "Name cannot be blank." };
      }
      if (trimmed.length > 200) {
        return { ok: false, reason: "Name is too long (max 200 chars)." };
      }
      // Defensive: strip ASCII control chars (0x00–0x1F) other than space.
      // Tab/newline in a title input would either be sanitized by the browser
      // <input type="text"> or — if synthesized via the Server Action call —
      // need to be rejected here.
      // eslint-disable-next-line no-control-regex
      if (/[\x00-\x1f]/.test(trimmed)) {
        return { ok: false, reason: "Name contains invalid characters." };
      }

      const { data, error } = await supabase
        .from("walkthroughs")
        .update({ name: trimmed })
        .eq("id", input.walkthroughId)
        .eq("owner_id", user.id)
        .select("updated_at")
        .single();

      if (error || !data) {
        return { ok: false, reason: error?.message ?? "Save failed." };
      }

      revalidatePath("/");
      revalidatePath(`/walkthroughs/${input.walkthroughId}`);
      return { ok: true, updatedAt: data.updated_at };
    }
    ```

    Note: this action does NOT redirect (deliberately — it's called from a client orchestrator like `<InlineTitle>`, not from a `<form>`). The trim + 200-char + control-char checks are defense-in-depth — the Supabase RLS still gates ownership.

    **Control-char regex shape — REQUIRED:** The regex literal MUST be exactly `/[\x00-\x1f]/` (a character-class spanning the C0 control range, NUL through Unit Separator). DO NOT write `/[-\x1f]/` — that collapses to "hyphen OR \x1f" and would reject every legitimate walkthrough name containing a hyphen (e.g., the brownfield walkthrough `"Collier NYC - 120 East 23rd Street"` cited in CONTEXT.md `<canonical_refs>`). The `eslint-disable-next-line no-control-regex` comment above the regex is correct as-is and stays.

    **Step 1.5 — Append a Vitest test block to `apps/web/src/app/actions.test.ts` covering `renameWalkthroughAction`'s control-char branch.**

    The file already exists from Plan 02 (Task 1's stubbed-integration test for `registerFloorAssetAction`'s SVG-content branch). Append a NEW `describe` block — do NOT overwrite the existing Plan 02 cases.

    Required cases (mock `createClient` similarly to Plan 02 — the mocked `from("walkthroughs").update(...).eq(...).eq(...).select(...).single()` chain resolves with `{ data: { updated_at: "2026-04-25T00:00:00Z" }, error: null }`; mock `requireUser` to return `{ id: "user-1", email: "test@example.com" }`):

    | # | Input name | Expected result |
    |---|------------|-----------------|
    | a | `"Collier NYC - 120 East 23rd Street"` | `{ ok: true, updatedAt: "2026-04-25T00:00:00Z" }` — hyphens MUST be accepted (regression test for BLOCKER 1 / SAVE-01) |
    | b | `"Plain ASCII Name"` | `{ ok: true, ... }` |
    | c | `"Bad\x07Name"` (contains BEL) | `{ ok: false, reason: "Name contains invalid characters." }` |
    | d | `"Tab\tName"` (contains 0x09 / tab) | `{ ok: false, reason: "Name contains invalid characters." }` |
    | e | `"   "` (empty after trim) | `{ ok: false, reason: "Name cannot be blank." }` |
    | f | `"a".repeat(201)` | `{ ok: false, reason: "Name is too long (max 200 chars)." }` |

    Concrete skeleton (append to the existing file):

    ```typescript
    import { describe, it, expect, vi, beforeEach } from "vitest";
    // (existing Plan 02 imports + mocks live above — do NOT duplicate them)
    import { renameWalkthroughAction } from "./actions";

    describe("renameWalkthroughAction — control-char regex", () => {
      beforeEach(() => {
        vi.clearAllMocks();
        // Configure the createClient mock so the success-path UPDATE chain resolves
        // with a row containing updated_at. (See Plan 02's actions.test.ts setup.)
      });

      it("accepts names containing hyphens (regression: BLOCKER 1)", async () => {
        const out = await renameWalkthroughAction({
          walkthroughId: "wt-1",
          name: "Collier NYC - 120 East 23rd Street",
        });
        expect(out.ok).toBe(true);
        if (out.ok) expect(out.updatedAt).toBe("2026-04-25T00:00:00Z");
      });

      it("rejects names containing BEL (0x07)", async () => {
        const out = await renameWalkthroughAction({
          walkthroughId: "wt-1",
          name: "Bad\x07Name",
        });
        expect(out.ok).toBe(false);
        if (!out.ok) expect(out.reason).toBe("Name contains invalid characters.");
      });

      it("rejects names containing tab (0x09)", async () => {
        const out = await renameWalkthroughAction({
          walkthroughId: "wt-1",
          name: "Tab\tName",
        });
        expect(out.ok).toBe(false);
      });

      it("rejects blank names after trim", async () => {
        const out = await renameWalkthroughAction({
          walkthroughId: "wt-1",
          name: "   ",
        });
        expect(out.ok).toBe(false);
        if (!out.ok) expect(out.reason).toBe("Name cannot be blank.");
      });

      it("rejects names >200 chars", async () => {
        const out = await renameWalkthroughAction({
          walkthroughId: "wt-1",
          name: "a".repeat(201),
        });
        expect(out.ok).toBe(false);
        if (!out.ok) expect(out.reason).toBe("Name is too long (max 200 chars).");
      });
    });
    ```

    These cases are the regression suite for the BLOCKER-1 fix — together they assert that the corrected `/[\x00-\x1f]/` regex accepts hyphens (preserving SAVE-01 acceptance for real customer names like the brownfield reference `"Collier NYC - 120 East 23rd Street"`) and still rejects the C0 control range (preserving the T-02-04-06 mitigation).

    **Step 2 — Write `apps/web/src/components/viewer/inline-title.tsx`.**

    `'use client'`. Pattern from RESEARCH.md §Code Examples Operation 2.

    ```tsx
    "use client";

    import { useEffect, useState, useTransition } from "react";
    import { renameWalkthroughAction } from "@/app/actions";

    type Props = {
      walkthroughId: string;
      initialName: string;
      onSaved: (newName: string, savedAtMs: number) => void;
      onError: (reason: string) => void;
    };

    export function InlineTitle({ walkthroughId, initialName, onSaved, onError }: Props) {
      const [name, setName] = useState(initialName);
      const [editing, setEditing] = useState(false);
      const [pending, startTransition] = useTransition();

      // Reset name when initialName changes (e.g., after a successful save in the parent state).
      useEffect(() => {
        setName(initialName);
      }, [initialName]);

      function commit() {
        setEditing(false);
        const next = name.trim();
        if (!next) {
          setName(initialName);
          return;
        }
        if (next === initialName.trim()) return;

        startTransition(async () => {
          const result = await renameWalkthroughAction({ walkthroughId, name: next });
          if (!result.ok) {
            onError(result.reason);
            setName(initialName);
            return;
          }
          onSaved(next, Date.now());
          // Update tab pill cached name (Plan 03 tab shell listens for this)
          window.dispatchEvent(
            new CustomEvent("walkthrough.renamed", {
              detail: { walkthroughId, name: next },
            }),
          );
        });
      }

      if (editing) {
        return (
          <input
            data-testid="inline-title"
            data-state="editing"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                (e.currentTarget as HTMLInputElement).blur();
              } else if (e.key === "Escape") {
                setName(initialName);
                setEditing(false);
              }
            }}
            placeholder="Untitled walkthrough"
            disabled={pending}
            className="w-full bg-transparent text-[15px] font-semibold text-[var(--text-primary)] outline-none border-b border-[var(--accent)] py-0.5"
          />
        );
      }

      return (
        <button
          data-testid="inline-title"
          data-state="idle"
          type="button"
          onClick={() => setEditing(true)}
          className="text-left text-[15px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] cursor-text border-b border-transparent hover:border-[var(--border-2)] py-0.5"
          aria-label="Rename walkthrough"
        >
          {name || "Untitled walkthrough"}
        </button>
      );
    }
    ```

    **Step 3 — Write `apps/web/src/components/viewer/saved-indicator.tsx`.**

    `'use client'`. Pattern from RESEARCH.md §Code Examples Operation 3 with the UI-SPEC threshold ladder.

    ```tsx
    "use client";

    import { useEffect, useState } from "react";

    type Props = { savedAt: number | null };

    function format(deltaMs: number): string {
      if (deltaMs < 60_000) return "saved just now";
      const minutes = Math.floor(deltaMs / 60_000);
      if (minutes < 60) return `saved ${minutes} min ago`;
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return `saved ${hours} hr ago`;
      const days = Math.floor(hours / 24);
      return days === 1 ? "saved 1 day ago" : `saved ${days} days ago`;
    }

    export function SavedIndicator({ savedAt }: Props) {
      const [, force] = useState(0);
      useEffect(() => {
        const t = setInterval(() => force((n) => n + 1), 30_000);
        return () => clearInterval(t);
      }, []);

      if (savedAt === null) return null;

      return (
        <span data-testid="saved-indicator" className="text-[12px] text-[var(--text-muted)]">
          {format(Date.now() - savedAt)}
        </span>
      );
    }
    ```

    **Step 4 — Write `apps/web/src/components/viewer/share-modal.tsx`.**

    `'use client'`. Native `<dialog>` element + `useRef`. Two sections (invite-by-email, read-only link).

    ```tsx
    "use client";

    import { useEffect, useRef, useState, useTransition } from "react";
    import {
      generateReadOnlyShareLinkAction,
      inviteViewerAction,
    } from "@/app/actions";

    type Props = {
      walkthroughId: string;
      open: boolean;
      onClose: () => void;
    };

    export function ShareModal({ walkthroughId, open, onClose }: Props) {
      const dialogRef = useRef<HTMLDialogElement>(null);
      const [linkBusy, startLinkTransition] = useTransition();
      const [linkStatus, setLinkStatus] = useState<{ kind: "idle" } | { kind: "copied"; url: string } | { kind: "error"; message: string }>({ kind: "idle" });

      useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (open && !dialog.open) {
          dialog.showModal();
        } else if (!open && dialog.open) {
          dialog.close();
        }
      }, [open]);

      function handleCopyLink() {
        startLinkTransition(async () => {
          const result = await generateReadOnlyShareLinkAction({ walkthroughId });
          if (!result.ok) {
            setLinkStatus({ kind: "error", message: result.reason });
            return;
          }
          try {
            await navigator.clipboard.writeText(result.url);
            setLinkStatus({ kind: "copied", url: result.url });
          } catch (e) {
            setLinkStatus({ kind: "error", message: e instanceof Error ? e.message : "Couldn't copy link." });
          }
        });
      }

      return (
        <dialog
          ref={dialogRef}
          data-testid="share-modal"
          onClose={onClose}
          onClick={(e) => {
            // Click on backdrop = close (e.target === e.currentTarget when clicking the dialog itself, NOT its content)
            if (e.target === e.currentTarget) onClose();
          }}
          className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 text-[var(--text-primary)] backdrop:bg-[rgba(15,17,21,0.85)] backdrop:backdrop-blur-md w-[480px] max-w-[90vw]"
        >
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-[15px] font-semibold">Share walkthrough</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close share dialog"
              className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-1)]"
            >
              ×
            </button>
          </div>

          <section className="mt-5">
            <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">Invite by email</h3>
            <form
              action={inviteViewerAction}
              className="mt-2 flex items-center gap-2"
            >
              <input type="hidden" name="walkthroughId" value={walkthroughId} />
              <input
                name="inviteeEmail"
                type="email"
                required
                placeholder="name@example.com"
                className="flex-1 rounded-md border border-[var(--border-2)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                className="rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white"
              >
                Send invite
              </button>
            </form>
          </section>

          <section className="mt-5">
            <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">Read-only link</h3>
            <button
              type="button"
              onClick={handleCopyLink}
              disabled={linkBusy}
              className="mt-2 rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
            >
              Copy link
            </button>
            {linkStatus.kind === "copied" ? (
              <p className="mt-2 text-[12px] text-[var(--text-muted)]">Link copied to clipboard.</p>
            ) : null}
            {linkStatus.kind === "error" ? (
              <p className="mt-2 text-[12px] text-[var(--destructive)]">{linkStatus.message}</p>
            ) : null}
          </section>
        </dialog>
      );
    }
    ```

    Note: the legacy `inviteViewerAction` is `(formData: FormData) => redirect(...)` — using it inside a `<form action={...}>` works correctly (the redirect navigates the URL, which is fine: the user stays on the same walkthrough page). For invite errors, the modal does not currently surface them — Phase 2 accepts this; deferred polish for Phase 6 if real users complain.

    **Step 5 — Write `apps/web/src/components/viewer/viewer-top-bar.tsx`.**

    `'use client'`. Composes the title + meta line + Share button. Uses InlineTitle, SavedIndicator, ShareModal.

    ```tsx
    "use client";

    import { useState } from "react";
    import { InlineTitle } from "./inline-title";
    import { SavedIndicator } from "./saved-indicator";
    import { ShareModal } from "./share-modal";

    type Props = {
      walkthroughId: string;
      title: string;
      formatLabel: string;       // e.g. "PDF", "PNG", "JPEG", "HEIC", or "Mixed"
      floorCount: number;
      nodeCount: number;
      savedAt: number | null;
      onTitleSaved: (name: string, savedAtMs: number) => void;
      onTitleError: (reason: string) => void;
    };

    export function ViewerTopBar({
      walkthroughId,
      title,
      formatLabel,
      floorCount,
      nodeCount,
      savedAt,
      onTitleSaved,
      onTitleError,
    }: Props) {
      const [shareOpen, setShareOpen] = useState(false);
      const floorWord = floorCount === 1 ? "floor" : "floors";
      const nodeWord = nodeCount === 1 ? "node" : "nodes";

      return (
        <header
          data-testid="viewer-top-bar"
          className="flex h-[52px] items-center justify-between gap-4 border-b border-[var(--border-1)] bg-[var(--bg-chrome)] px-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="min-w-0 flex-1">
              <InlineTitle
                walkthroughId={walkthroughId}
                initialName={title}
                onSaved={onTitleSaved}
                onError={onTitleError}
              />
              <div className="text-[12px] text-[var(--text-muted)]">
                {formatLabel}{' · '}{floorCount} {floorWord}{' · '}{nodeCount} {nodeWord}
                {savedAt !== null ? (
                  <>
                    {' · '}
                    <SavedIndicator savedAt={savedAt} />
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Recording dot HIDDEN per D-14 — no placeholder element ships in Phase 2.
                Phase 5 will add <RecordingIndicator /> here with real recording state. */}
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 py-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
            >
              Share
            </button>
          </div>

          <ShareModal walkthroughId={walkthroughId} open={shareOpen} onClose={() => setShareOpen(false)} />
        </header>
      );
    }
    ```

    Note: per D-04, there is NO Done button and NO back arrow in this component. Per D-14, the recording dot is intentionally absent (a comment marks the slot for Phase 5).
  </action>
  <verify>
    <automated>node -e "const fs = require('fs'); const a = fs.readFileSync('apps/web/src/app/actions.ts','utf8'); if (!/renameWalkthroughAction/.test(a) || !/RenameWalkthroughResult/.test(a)) { console.error('actions.ts missing renameWalkthroughAction'); process.exit(1); } /* control-char regex literal /[\\x00-\\x1f]/ is checked via a separate grep -F step chained after this node script (avoids bash->node->JS->regex escape fragility) */ const it = fs.readFileSync('apps/web/src/components/viewer/inline-title.tsx','utf8'); if (!/data-testid=\"inline-title\"/.test(it) || !/renameWalkthroughAction/.test(it) || !/walkthrough.renamed/.test(it) || !/Untitled walkthrough/.test(it)) { console.error('inline-title.tsx missing required strings'); process.exit(1); } const si = fs.readFileSync('apps/web/src/components/viewer/saved-indicator.tsx','utf8'); if (!/data-testid=\"saved-indicator\"/.test(si) || !/saved just now/.test(si) || !/min ago/.test(si) || !/setInterval.*30_000/.test(si)) { console.error('saved-indicator.tsx missing thresholds or 30s tick'); process.exit(1); } const tb = fs.readFileSync('apps/web/src/components/viewer/viewer-top-bar.tsx','utf8'); if (!/data-testid=\"viewer-top-bar\"/.test(tb) || !/Share/.test(tb) || /Done/.test(tb) || /BackArrow|back arrow/i.test(tb)) { console.error('viewer-top-bar.tsx missing Share or contains forbidden Done/back-arrow'); process.exit(1); } const sm = fs.readFileSync('apps/web/src/components/viewer/share-modal.tsx','utf8'); if (!/data-testid=\"share-modal\"/.test(sm) || !/Share walkthrough/.test(sm) || !/Invite by email/.test(sm) || !/Read-only link/.test(sm) || !/Link copied to clipboard/.test(sm) || !/showModal/.test(sm)) { console.error('share-modal.tsx missing required copy or native dialog'); process.exit(1); } console.log('OK Task 1 files'); " && grep -F -- '/[\x00-\x1f]/' apps/web/src/app/actions.ts >/dev/null || { echo 'actions.ts renameWalkthroughAction missing literal /[\x00-\x1f]/ control-char regex (BLOCKER 1 regression)'; exit 1; } && npm --workspace=@walkthrough/web run typecheck</automated>
  </verify>
  <done>
    - `actions.ts` exports `renameWalkthroughAction` returning `{ ok: true, updatedAt } | { ok: false, reason }` shape.
    - `inline-title.tsx` toggles between `data-state="idle"` button and `data-state="editing"` input; commits on blur/Enter, reverts on Escape, dispatches `walkthrough.renamed` on success.
    - `saved-indicator.tsx` ticks every 30s, applies the UI-SPEC threshold ladder.
    - `viewer-top-bar.tsx` composes title + meta + Share, has NO Done button, NO back arrow, NO recording dot placeholder.
    - `share-modal.tsx` uses native `<dialog>` + `showModal()`, has both invite-form and copy-link sections with verbatim UI-SPEC copy.
    - `npm --workspace=@walkthrough/web run typecheck` exits 0.
  </done>
</task>

<task type="auto">
  <name>Task 2: Write the renderers — pdf-renderer.tsx (workerSrc + Document/Page), heic-renderer.tsx (lazy decode), image-renderer.tsx (format dispatcher), asset-canvas.tsx</name>
  <files>apps/web/src/components/viewer/pdf-renderer.tsx, apps/web/src/components/viewer/heic-renderer.tsx, apps/web/src/components/viewer/image-renderer.tsx, apps/web/src/components/viewer/asset-canvas.tsx</files>
  <read_first>
    - apps/web/public/pdf.worker.min.mjs (Plan 01 placed this here; verify it's >100KB)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pattern 2: react-pdf lazy mount with ssr: false and Turbopack-safe worker" lines 359-446 (full PdfRenderer reference)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pattern 3: HEIC decode via await import() chunked off the main bundle" lines 448-505 (full HeicRenderer reference)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pitfall 2" + §"Pitfall 3" + §"Pitfall 4" + §"Pitfall 5" + §"Pitfall 8" (encoding artifact — use {' · '} JSX expressions)
    - .planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md §"apps/web/src/components/viewer/pdf-renderer.tsx" + §"apps/web/src/components/viewer/heic-renderer.tsx" + §"apps/web/src/components/viewer/image-renderer.tsx"
    - node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md (lines 60-72 on `dynamic({ ssr: false })`; lines 99-128 on `await import()` chunking)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Page composition (walkthrough viewer)" ASCII diagram (canvas-deep background; page floats with white-ish bg)
  </read_first>
  <action>
    **Step 1 — Write `apps/web/src/components/viewer/pdf-renderer.tsx`.**

    `'use client'`. The single module that BOTH sets `pdfjs.GlobalWorkerOptions.workerSrc` AND mounts `<Document>`. This is Pitfall 2 — they MUST be in the same file.

    ```tsx
    "use client";

    import { useEffect, useState } from "react";
    import { Document, Page, pdfjs } from "react-pdf";
    import "react-pdf/dist/Page/AnnotationLayer.css";
    import "react-pdf/dist/Page/TextLayer.css";

    // CRITICAL — set in the SAME module as <Document/> mount per react-pdf v10 docs.
    // CRITICAL — public/-hosted path NOT bundler-resolved; sidesteps the Turbopack
    // worker bug (https://github.com/wojtekmaj/react-pdf/issues/1856).
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

    type Props = {
      signedUrl: string;
      scale: number;
      onPagesLoaded: (pageCount: number) => void;
    };

    export function PdfRenderer({ signedUrl, scale, onPagesLoaded }: Props) {
      const [pages, setPages] = useState<number | null>(null);
      const [error, setError] = useState<Error | null>(null);

      useEffect(() => {
        if (pages !== null) onPagesLoaded(pages);
      }, [pages, onPagesLoaded]);

      if (error) {
        return (
          <div className="rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
            Couldn&rsquo;t load PDF{' · '}{error.message}
          </div>
        );
      }

      return (
        <div data-testid="pdf-renderer">
          <Document
            file={signedUrl}
            onLoadSuccess={(pdf) => setPages(pdf.numPages)}
            onLoadError={(e) => setError(e instanceof Error ? e : new Error(String(e)))}
            loading={<div className="px-4 py-3 text-[12px] text-[var(--text-muted)]">Loading PDF…</div>}
            className="flex flex-col items-center gap-6"
          >
            {pages
              ? Array.from({ length: pages }, (_, i) => (
                  <div
                    key={i}
                    id={`pdf-page-${i}`}
                    data-page-index={i}
                    className="bg-white shadow-lg"
                  >
                    <Page
                      pageNumber={i + 1}
                      scale={scale}
                      renderTextLayer={false}
                      renderAnnotationLayer={false}
                      loading={<div className="px-4 py-3 text-[12px] text-[var(--text-muted)]">Loading page {i + 1}…</div>}
                    />
                  </div>
                ))
              : null}
          </Document>
        </div>
      );
    }
    ```

    Each rendered page wraps in a `<div id="pdf-page-N" data-page-index="N">` so the floor rail's click-to-jump can use `document.getElementById(...)?.scrollIntoView({ behavior: 'smooth' })`.

    **Step 2 — Write `apps/web/src/components/viewer/heic-renderer.tsx`.**

    `'use client'`. Pattern from RESEARCH.md §Pattern 3.

    ```tsx
    "use client";

    import { useEffect, useState } from "react";

    type Props = { signedUrl: string; alt: string };

    export function HeicRenderer({ signedUrl, alt }: Props) {
      const [pngBlobUrl, setPngBlobUrl] = useState<string | null>(null);
      const [error, setError] = useState<Error | null>(null);

      useEffect(() => {
        let cancelled = false;
        let revokeUrl: string | null = null;

        async function decode() {
          try {
            const response = await fetch(signedUrl);
            if (!response.ok) {
              throw new Error(`Failed to fetch HEIC: ${response.status} ${response.statusText}`);
            }
            const buffer = await response.arrayBuffer();

            // Lazy import — Turbopack/Webpack splits this into its own chunk.
            // Pitfall 5: this MUST be `await import()`, not a static `import` at top.
            const heicDecodeModule = await import("heic-decode");
            const decode = heicDecodeModule.default;

            const decoded = await decode({ buffer: new Uint8Array(buffer) });
            if (cancelled) return;

            const { width, height, data } = decoded;
            const canvas = new OffscreenCanvas(width, height);
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("OffscreenCanvas 2d context unavailable");

            const imageData = new ImageData(
              new Uint8ClampedArray(data),
              width,
              height,
            );
            ctx.putImageData(imageData, 0, 0);
            const blob = await canvas.convertToBlob({ type: "image/png" });
            if (cancelled) return;

            revokeUrl = URL.createObjectURL(blob);
            setPngBlobUrl(revokeUrl);
          } catch (e) {
            if (!cancelled) {
              setError(e instanceof Error ? e : new Error(String(e)));
            }
          }
        }

        decode();

        return () => {
          cancelled = true;
          if (revokeUrl) URL.revokeObjectURL(revokeUrl);
        };
      }, [signedUrl]);

      if (error) {
        return (
          <div className="rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
            Couldn&rsquo;t decode HEIC{' · '}{error.message}
          </div>
        );
      }

      if (!pngBlobUrl) {
        return (
          <div className="px-4 py-3 text-[12px] text-[var(--text-muted)]">Decoding HEIC…</div>
        );
      }

      // eslint-disable-next-line @next/next/no-img-element
      return (
        <img
          data-testid="heic-renderer"
          src={pngBlobUrl}
          alt={alt}
          className="max-w-full bg-white shadow-lg"
        />
      );
    }
    ```

    The `eslint-disable @next/next/no-img-element` comment is needed because `next/image` doesn't accept blob: URLs cleanly under Turbopack — the raw `<img>` is correct here.

    **Step 3 — Write `apps/web/src/components/viewer/image-renderer.tsx`.**

    `'use client'` (parents are client components anyway). Format dispatcher — switches on `format` and includes the `default: throw new RangeError(...)` arm.

    ```tsx
    "use client";

    import type { FloorAssetFormat } from "@walkthrough/shared";
    import { HeicRenderer } from "./heic-renderer";

    type Props = {
      signedUrl: string;
      format: FloorAssetFormat;
      alt: string;
    };

    export function ImageRenderer({ signedUrl, format, alt }: Props) {
      switch (format) {
        case "png":
        case "jpeg":
        case "webp":
          // eslint-disable-next-line @next/next/no-img-element
          return (
            <img
              data-testid="image-renderer"
              data-format={format}
              src={signedUrl}
              alt={alt}
              className="max-w-full bg-white shadow-lg"
            />
          );
        case "heic":
          return <HeicRenderer signedUrl={signedUrl} alt={alt} />;
        case "pdf":
          throw new RangeError("ImageRenderer received format=pdf — use PdfRenderer instead.");
        default: {
          // Phase 1 anti-pattern: literal-union switch needs a runtime default arm.
          const _exhaustive: never = format;
          throw new RangeError(`Unsupported floor asset format: ${JSON.stringify(_exhaustive)}`);
        }
      }
    }
    ```

    **Step 4 — Write `apps/web/src/components/viewer/asset-canvas.tsx`.**

    `'use client'`. Per-floor canvas wrapper — wraps a single asset render (PDF or image) in the canvas chrome. Receives the asset, scale, and `onPagesLoaded` callback (only called for PDFs).

    ```tsx
    "use client";

    import dynamic from "next/dynamic";
    import type { FloorAssetRecord } from "@/lib/walkthroughs";
    import type { FloorAssetFormat } from "@walkthrough/shared";
    import { ImageRenderer } from "./image-renderer";

    const PdfRenderer = dynamic(
      () => import("./pdf-renderer").then((m) => m.PdfRenderer),
      {
        ssr: false,
        loading: () => (
          <div className="px-4 py-3 text-[12px] text-[var(--text-muted)]">Loading PDF…</div>
        ),
      },
    );

    type Props = {
      floorId: string;
      asset: FloorAssetRecord;
      scale: number;
      onPagesLoaded: (floorId: string, pageCount: number) => void;
    };

    export function AssetCanvas({ floorId, asset, scale, onPagesLoaded }: Props) {
      if (!asset.signedUrl) {
        return (
          <div data-testid="asset-canvas" data-state="missing-url" className="px-4 py-3 text-[12px] text-[var(--text-muted)]">
            Asset URL unavailable.
          </div>
        );
      }

      const format = asset.format as FloorAssetFormat;

      return (
        <div data-testid="asset-canvas" data-floor-id={floorId} data-format={format} className="bg-[var(--bg-canvas-deep)] py-6 px-4 flex justify-center">
          <div className="max-w-full">
            {format === "pdf" ? (
              <PdfRenderer
                signedUrl={asset.signedUrl}
                scale={scale}
                onPagesLoaded={(pages) => onPagesLoaded(floorId, pages)}
              />
            ) : (
              <ImageRenderer
                signedUrl={asset.signedUrl}
                format={format}
                alt={asset.original_filename}
              />
            )}
          </div>
        </div>
      );
    }
    ```

    The `next/dynamic({ ssr: false })` import wraps `pdf-renderer.tsx` so the worker-init module only loads on the client (Pitfall 4).
  </action>
  <verify>
    <automated>node -e "const fs = require('fs'); const pr = fs.readFileSync('apps/web/src/components/viewer/pdf-renderer.tsx','utf8'); if (!/data-testid=\"pdf-renderer\"/.test(pr) || !/GlobalWorkerOptions.workerSrc.*\\/pdf.worker.min.mjs/.test(pr) || !/from \"react-pdf\"/.test(pr) || !/onLoadSuccess/.test(pr)) { console.error('pdf-renderer.tsx missing workerSrc, react-pdf import, or onLoadSuccess'); process.exit(1); } const hr = fs.readFileSync('apps/web/src/components/viewer/heic-renderer.tsx','utf8'); if (!/data-testid=\"heic-renderer\"/.test(hr) || !/await import\\(\"heic-decode\"\\)/.test(hr) || !/OffscreenCanvas/.test(hr) || !/URL.revokeObjectURL/.test(hr)) { console.error('heic-renderer.tsx missing required dynamic import or cleanup'); process.exit(1); } const ir = fs.readFileSync('apps/web/src/components/viewer/image-renderer.tsx','utf8'); if (!/data-testid=\"image-renderer\"/.test(ir) || !/throw new RangeError/.test(ir) || !/HeicRenderer/.test(ir)) { console.error('image-renderer.tsx missing testid, RangeError, or HeicRenderer'); process.exit(1); } const ac = fs.readFileSync('apps/web/src/components/viewer/asset-canvas.tsx','utf8'); if (!/data-testid=\"asset-canvas\"/.test(ac) || !/dynamic\\(/.test(ac) || !/ssr: false/.test(ac)) { console.error('asset-canvas.tsx missing testid or dynamic({ ssr: false })'); process.exit(1); } console.log('OK Task 2 renderers'); " && npm --workspace=@walkthrough/web run typecheck</automated>
  </verify>
  <done>
    - `pdf-renderer.tsx` sets `pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"` in the SAME module as `<Document>` mount.
    - `heic-renderer.tsx` uses `await import("heic-decode")` inside a useEffect, decodes via OffscreenCanvas, sets blob URL, cleans up on unmount.
    - `image-renderer.tsx` switches on format, has `default: throw new RangeError(...)` arm closing the Phase 1 anti-pattern.
    - `asset-canvas.tsx` imports `pdf-renderer.tsx` via `next/dynamic({ ssr: false })`.
    - `npm --workspace=@walkthrough/web run typecheck` exits 0.
  </done>
</task>

<task type="auto">
  <name>Task 3: Write floor-rail.tsx, viewer-toolbar.tsx, zoom-controls.tsx, walkthrough-viewer.tsx + rewrite walkthroughs/[id]/page.tsx</name>
  <files>apps/web/src/components/viewer/floor-rail.tsx, apps/web/src/components/viewer/viewer-toolbar.tsx, apps/web/src/components/viewer/zoom-controls.tsx, apps/web/src/components/viewer/walkthrough-viewer.tsx, apps/web/src/app/walkthroughs/[id]/page.tsx</files>
  <read_first>
    - apps/web/src/lib/walkthroughs.ts (`WalkthroughDetails`, `FloorRecord`, `FloorAssetRecord`, `NodeRecord`)
    - All Task 1 + Task 2 files just written
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Floor rail" copy + size (200px wide, 32×40px thumbnail, "FLOORS" eyebrow, "Page {N}" / filename-minus-extension, "0 nodes" / "1 node" / "{N} nodes")
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Toolbar (floating, in-viewer)" tooltip + aria-label table for ALL 7 buttons
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Zoom controls" copy table (`−`, `+`, `⤢` fit width, `{N}%`)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Asset & Layout Contracts" → "Page composition (walkthrough viewer)" ASCII diagram (toolbar floating top-left, zoom floating bottom-right)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Q3" lines 997-1014 (zoom: scale prop on `<Page>`); §"Q8" lines 1093-1120 (page→floor at-render-time mapping)
    - .planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md §"apps/web/src/components/viewer/floor-rail.tsx" + §"apps/web/src/components/viewer/walkthrough-viewer.tsx"
    - apps/web/src/app/walkthroughs/[id]/page.tsx (full legacy file — for understanding the data fetch + counts pattern, NOT the layout. Lines 18-37 + 75-78 are the patterns to copy; everything else is being replaced)
    - .planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md D-15 (no empty walkthrough tab) + D-16 (rail hides when zero floors)
  </read_first>
  <action>
    **Step 1 — Write `apps/web/src/components/viewer/floor-rail.tsx`.**

    `'use client'`. Iterates `floors.flatMap(f => entries(f))` where each `entries(f)` returns one entry per page (PDF) or one entry (image). Hides entirely when `floors.length === 0` (D-16).

    ```tsx
    "use client";

    import type { FloorRecord, NodeRecord } from "@/lib/walkthroughs";

    type Props = {
      floors: FloorRecord[];
      nodes: NodeRecord[];
      pdfPageCounts: Record<string, number>; // floorId → page count, populated by PdfRenderer onPagesLoaded
      activePageKey: string | null;          // "<floorId>:<pageIndex>" of the visible page
      onJump: (floorId: string, pageIndex: number) => void;
    };

    type RailEntry = {
      key: string;        // "<floorId>:<pageIndex>"
      floorId: string;
      pageIndex: number;
      title: string;
      nodeCount: number;
      thumbnailHint: string;  // for placeholder before real thumbnails ship
    };

    function deriveEntries(floors: FloorRecord[], nodes: NodeRecord[], pdfPageCounts: Record<string, number>): RailEntry[] {
      const entries: RailEntry[] = [];
      for (const floor of floors) {
        const activeAsset =
          floor.floor_assets.find((a) => a.id === floor.active_asset_id) ??
          floor.floor_assets.find((a) => a.signedUrl) ??
          floor.floor_assets[0];
        const isPdf = activeAsset?.format === "pdf";
        // Phase 2: per-page node counts are NOT yet computable (DB has only floor_id, not page_index/x_pct/y_pct on nodes — see Phase 6 CONC-04).
        // Show floor-level node count on every page entry; correct per-page filtering ships in Phase 3.
        const floorNodeCount = nodes.filter((n) => n.floor_id === floor.id).length;
        if (isPdf) {
          const pageCount = pdfPageCounts[floor.id] ?? 1;
          for (let i = 0; i < pageCount; i++) {
            entries.push({
              key: `${floor.id}:${i}`,
              floorId: floor.id,
              pageIndex: i,
              title: `Page ${i + 1}`,
              nodeCount: floorNodeCount,
              thumbnailHint: "PDF",
            });
          }
        } else {
          const filenameNoExt = (activeAsset?.original_filename ?? floor.name).replace(/\.[^.]+$/, "");
          entries.push({
            key: `${floor.id}:0`,
            floorId: floor.id,
            pageIndex: 0,
            title: filenameNoExt.slice(0, 24) + (filenameNoExt.length > 24 ? "…" : ""),
            nodeCount: floorNodeCount,
            thumbnailHint: (activeAsset?.format ?? "IMG").toUpperCase(),
          });
        }
      }
      return entries;
    }

    export function FloorRail({ floors, nodes, pdfPageCounts, activePageKey, onJump }: Props) {
      // D-16: rail hidden entirely when zero floors. Returns null so the canvas
      // takes full width.
      if (floors.length === 0) return null;

      const entries = deriveEntries(floors, nodes, pdfPageCounts);

      return (
        <aside
          data-testid="floor-rail"
          className="w-[200px] shrink-0 border-r border-[var(--border-1)] bg-[var(--bg-chrome)] py-4 overflow-y-auto"
        >
          <h2 className="px-4 text-[12px] font-semibold uppercase tracking-[0.5px] text-[var(--text-muted)]">
            Floors
          </h2>
          <ul className="mt-3 space-y-1 px-2">
            {entries.map((entry) => {
              const isActive = entry.key === activePageKey;
              const wordNode = entry.nodeCount === 1 ? "node" : "nodes";
              return (
                <li key={entry.key}>
                  <button
                    type="button"
                    onClick={() => onJump(entry.floorId, entry.pageIndex)}
                    data-floor-id={entry.floorId}
                    data-page-index={entry.pageIndex}
                    data-active={isActive}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-[12px] transition-colors ${
                      isActive
                        ? "bg-[var(--accent-bg)] text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"
                    }`}
                  >
                    <span
                      data-testid="floor-thumb"
                      aria-hidden="true"
                      className="flex h-10 w-8 items-center justify-center rounded-sm bg-[var(--bg-elev-1)] text-[10px] text-[var(--text-muted)] shrink-0"
                    >
                      {entry.thumbnailHint}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{entry.title}</p>
                      <p className="text-[var(--text-muted)]">{entry.nodeCount} {wordNode}</p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      );
    }
    ```

    Note on thumbnails: per UI-SPEC §Spacing Scale "Floor thumbnail: 32×40px (mockup `.floor-thumb`)" — we render a 32×40 placeholder showing "PDF" / "PNG" / "JPEG" / "HEIC". Real `react-pdf` thumbnail rendering is a Discretion item; for Phase 2's "demo without embarrassment" bar, the hint is sufficient. If thumbnails are needed later, a `<Page width={32} renderMode="canvas" />` invocation can be wired into `<FloorThumbnail>` post-Phase-2.

    **Step 2 — Write `apps/web/src/components/viewer/viewer-toolbar.tsx`.**

    `'use client'`. Floating absolute-positioned at top-left of canvas. 7 buttons per VIEW-08 + UI-SPEC tooltip table.

    ```tsx
    "use client";

    type ToolId = "select" | "place-node" | "notes" | "pen" | "highlighter" | "photo" | "video";

    const TOOLS: Array<{ id: ToolId; glyph: string; label: string; ariaLabel: string }> = [
      { id: "select", glyph: "↖", label: "Select / pan", ariaLabel: "Select or pan tool" },
      { id: "place-node", glyph: "●", label: "Place node", ariaLabel: "Place node tool" },
      { id: "notes", glyph: "✎", label: "Notes", ariaLabel: "Notes tool" },
      { id: "pen", glyph: "✒", label: "Pen", ariaLabel: "Pen tool" },
      { id: "highlighter", glyph: "▰", label: "Highlighter", ariaLabel: "Highlighter tool" },
      { id: "photo", glyph: "◉", label: "Photo", ariaLabel: "Add photo tool" },
      { id: "video", glyph: "▶", label: "Video", ariaLabel: "Add video tool" },
    ];

    type Props = {
      activeTool: ToolId;
      onToolChange: (tool: ToolId) => void;
    };

    export function ViewerToolbar({ activeTool, onToolChange }: Props) {
      return (
        <div
          data-testid="viewer-toolbar"
          className="absolute left-4 top-4 z-10 flex flex-col gap-1 rounded-lg border border-[var(--border-2)] bg-[var(--bg-chrome)] p-1 shadow-lg"
        >
          {TOOLS.map((tool) => {
            const isActive = tool.id === activeTool;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onToolChange(tool.id)}
                data-tool={tool.id}
                data-active={isActive}
                aria-label={tool.ariaLabel}
                title={tool.label}
                className={`flex h-10 w-10 items-center justify-center rounded-md text-[18px] transition-colors ${
                  isActive
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
                }`}
              >
                <span aria-hidden="true">{tool.glyph}</span>
              </button>
            );
          })}
        </div>
      );
    }
    ```

    **Step 3 — Write `apps/web/src/components/viewer/zoom-controls.tsx`.**

    `'use client'`. Floating bottom-right.

    ```tsx
    "use client";

    type ZoomMode = "custom" | "fit-page" | "fit-width";

    type Props = {
      scale: number;       // 0..N — when zoomMode === "custom"
      zoomMode: ZoomMode;
      onZoomIn: () => void;
      onZoomOut: () => void;
      onFitPage: () => void;
      onFitWidth: () => void;
    };

    export function ZoomControls({ scale, zoomMode, onZoomIn, onZoomOut, onFitPage, onFitWidth }: Props) {
      const percentLabel = `${Math.round(scale * 100)}%`;

      return (
        <div
          data-testid="zoom-controls"
          className="absolute right-4 bottom-4 z-10 flex items-center gap-1 rounded-lg border border-[var(--border-2)] bg-[var(--bg-chrome)] p-1 shadow-lg"
        >
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[16px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
          >
            <span aria-hidden="true">−</span>
          </button>
          <span className="px-2 text-[12px] tabular-nums text-[var(--text-secondary)]">{percentLabel}</span>
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[16px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
          >
            <span aria-hidden="true">+</span>
          </button>
          <div className="mx-1 h-5 w-px bg-[var(--border-2)]" />
          <button
            type="button"
            onClick={onFitPage}
            aria-label="Fit page"
            data-active={zoomMode === "fit-page"}
            className="flex h-8 items-center rounded-md px-2 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:bg-[var(--accent-bg)] data-[active=true]:text-[var(--text-primary)]"
          >
            Fit page
          </button>
          <button
            type="button"
            onClick={onFitWidth}
            aria-label="Fit width"
            data-active={zoomMode === "fit-width"}
            className="flex h-8 items-center rounded-md px-2 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:bg-[var(--accent-bg)] data-[active=true]:text-[var(--text-primary)]"
          >
            Fit width
            <span aria-hidden="true" className="ml-1 text-[14px]">⤢</span>
          </button>
        </div>
      );
    }
    ```

    **Step 4 — Write `apps/web/src/components/viewer/walkthrough-viewer.tsx`.**

    `'use client'`. The big composer. Mounts ViewerTopBar + FloorRail + ViewerToolbar + ZoomControls + AssetCanvas-per-floor in continuous scroll.

    ```tsx
    "use client";

    import { useCallback, useState } from "react";
    import type { WalkthroughDetails } from "@/lib/walkthroughs";
    import { ViewerTopBar } from "./viewer-top-bar";
    import { FloorRail } from "./floor-rail";
    import { ViewerToolbar } from "./viewer-toolbar";
    import { ZoomControls } from "./zoom-controls";
    import { AssetCanvas } from "./asset-canvas";

    type ToolId = "select" | "place-node" | "notes" | "pen" | "highlighter" | "photo" | "video";
    type ZoomMode = "custom" | "fit-page" | "fit-width";

    type Props = { initialData: WalkthroughDetails };

    function deriveFormatLabel(details: WalkthroughDetails): string {
      const formats = new Set<string>();
      for (const floor of details.floors) {
        for (const asset of floor.floor_assets) {
          formats.add(asset.format);
        }
      }
      if (formats.size === 0) return "";
      if (formats.size === 1) {
        const only = [...formats][0]?.toUpperCase() ?? "";
        return only === "JPEG" ? "JPG" : only;
      }
      return "Mixed";
    }

    export function WalkthroughViewer({ initialData }: Props) {
      const [name, setName] = useState(initialData.name);
      const [savedAt, setSavedAt] = useState<number | null>(null);
      const [titleError, setTitleError] = useState<string | null>(null);
      const [activeTool, setActiveTool] = useState<ToolId>("select");
      const [scale, setScale] = useState(1);
      const [zoomMode, setZoomMode] = useState<ZoomMode>("custom");
      const [pdfPageCounts, setPdfPageCounts] = useState<Record<string, number>>({});
      const [activePageKey] = useState<string | null>(null); // wired in Phase 3 via IntersectionObserver

      const formatLabel = deriveFormatLabel(initialData);
      const floorCount = initialData.floors.length;
      const nodeCount = initialData.nodes.length;

      const handleTitleSaved = useCallback((newName: string, ts: number) => {
        setName(newName);
        setSavedAt(ts);
        setTitleError(null);
      }, []);

      const handleTitleError = useCallback((reason: string) => {
        setTitleError(reason);
      }, []);

      const handlePagesLoaded = useCallback((floorId: string, pageCount: number) => {
        setPdfPageCounts((prev) => (prev[floorId] === pageCount ? prev : { ...prev, [floorId]: pageCount }));
      }, []);

      const handleJump = useCallback((floorId: string, pageIndex: number) => {
        const target = document.getElementById(`pdf-page-${pageIndex}`);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          // Image floor — find the asset-canvas element by data-floor-id
          const node = document.querySelector(
            `[data-testid="asset-canvas"][data-floor-id="${floorId}"]`,
          );
          (node as HTMLElement | null)?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, []);

      const onZoomIn = useCallback(() => {
        setScale((s) => Math.min(4, +(s + 0.25).toFixed(2)));
        setZoomMode("custom");
      }, []);
      const onZoomOut = useCallback(() => {
        setScale((s) => Math.max(0.25, +(s - 0.25).toFixed(2)));
        setZoomMode("custom");
      }, []);
      const onFitPage = useCallback(() => {
        // Phase 2 simplification: fit-page sets scale=1 (the natural page size).
        // True fit-page math (vs container height) is wired in Phase 3 once
        // pin overlays need the exact viewport math.
        setScale(1);
        setZoomMode("fit-page");
      }, []);
      const onFitWidth = useCallback(() => {
        // Phase 2 simplification: fit-width sets scale=1.5 — a sensible "make the
        // page fill the canvas width" approximation. True fit-width math
        // (canvas.clientWidth / page.naturalWidth) is wired in Phase 3.
        setScale(1.5);
        setZoomMode("fit-width");
      }, []);

      return (
        <div
          data-testid="walkthrough-viewer"
          className="flex h-full flex-1 flex-col bg-[var(--bg-canvas)]"
        >
          <ViewerTopBar
            walkthroughId={initialData.id}
            title={name}
            formatLabel={formatLabel}
            floorCount={floorCount}
            nodeCount={nodeCount}
            savedAt={savedAt}
            onTitleSaved={handleTitleSaved}
            onTitleError={handleTitleError}
          />
          {titleError ? (
            <div className="border-b border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-2 text-[12px] text-[var(--text-primary)]" role="alert">
              couldn&rsquo;t save{' · '}{titleError}
            </div>
          ) : null}

          <div className="relative flex flex-1 min-h-0 overflow-hidden">
            <FloorRail
              floors={initialData.floors}
              nodes={initialData.nodes}
              pdfPageCounts={pdfPageCounts}
              activePageKey={activePageKey}
              onJump={handleJump}
            />

            <div className="relative flex-1 min-w-0 overflow-y-auto">
              <ViewerToolbar activeTool={activeTool} onToolChange={setActiveTool} />

              {activeTool === "place-node" ? (
                <div
                  data-testid="place-node-banner"
                  className="sticky top-0 z-20 bg-[var(--accent)] px-4 py-2 text-center text-[13px] font-semibold text-white"
                >
                  Click anywhere on the floor plan to place a node
                </div>
              ) : null}

              <div className="flex flex-col gap-6 py-6">
                {initialData.floors.map((floor) => {
                  const activeAsset =
                    floor.floor_assets.find((a) => a.id === floor.active_asset_id) ??
                    floor.floor_assets.find((a) => a.signedUrl) ??
                    floor.floor_assets[0];
                  if (!activeAsset) return null;
                  return (
                    <AssetCanvas
                      key={floor.id}
                      floorId={floor.id}
                      asset={activeAsset}
                      scale={scale}
                      onPagesLoaded={handlePagesLoaded}
                    />
                  );
                })}
              </div>

              <ZoomControls
                scale={scale}
                zoomMode={zoomMode}
                onZoomIn={onZoomIn}
                onZoomOut={onZoomOut}
                onFitPage={onFitPage}
                onFitWidth={onFitWidth}
              />
            </div>
          </div>
        </div>
      );
    }
    ```

    Note: pin-overlays per page (Phase 3) and IntersectionObserver-driven `activePageKey` are deferred to Phase 3 — Phase 2 ships rail-click → smooth scroll, pins themselves are out of scope.

    **Step 5 — Rewrite `apps/web/src/app/walkthroughs/[id]/page.tsx` as a thin RSC.**

    Replace the entire current file (current file is the legacy form-style page being replaced):

    ```tsx
    import dynamic from "next/dynamic";
    import { notFound } from "next/navigation";
    import { requireUser } from "@/lib/auth";
    import { getWalkthroughDetails } from "@/lib/walkthroughs";

    // Viewer is dynamic-imported with ssr: false because react-pdf's worker init
    // would crash under SSR (Pitfall 4). The thin RSC fetches the data; the
    // <WalkthroughViewer> Client Component owns rendering.
    const WalkthroughViewer = dynamic(
      () =>
        import("@/components/viewer/walkthrough-viewer").then(
          (m) => m.WalkthroughViewer,
        ),
      { ssr: false, loading: () => null },
    );

    type Params = Promise<{ id: string }>;

    export default async function WalkthroughDetailPage({ params }: { params: Params }) {
      await requireUser();
      const { id } = await params;
      const walkthrough = await getWalkthroughDetails(id);

      if (!walkthrough) {
        notFound();
      }

      return <WalkthroughViewer initialData={walkthrough} />;
    }
    ```

    Notes:
    - `requireUser()` enforces auth — unauthed users redirect to `/auth`.
    - `getWalkthroughDetails(id)` returns null if the user lacks RLS access — `notFound()` renders Next 16's 404 (already wired by App Router).
    - The dynamic import with `ssr: false` is the canonical Pitfall 4 mitigation. The viewer's first-paint is a brief skeleton while the chunk loads — UI-SPEC's "Loading floor plan in viewer" overlay covers this gracefully (Plan 02's UploadProgressOverlay shows it post-upload).
    - The `<TabShell>` from Plan 03 wraps `children` at the layout level — this RSC's output IS the active-walkthrough-tab content slot.
    - Removed: the entire legacy form-style markup (lines 38-310), all `node.x`/`node.y` references (deferred to Phase 3 with the schema swap to `pageIndex/xPct/yPct`), the `searchParams.error` URL-banner pattern (replaced by inline UploadBanner / title-error banner), the `<AppHeader>` usage (replaced by Plan 03's tab strip + avatar menu).
  </action>
  <verify>
    <automated>node -e "const fs = require('fs'); const fr = fs.readFileSync('apps/web/src/components/viewer/floor-rail.tsx','utf8'); if (!/data-testid=\"floor-rail\"/.test(fr) || !/data-testid=\"floor-thumb\"/.test(fr) || !/Floors/.test(fr) || !/floors.length === 0/.test(fr)) { console.error('floor-rail.tsx missing required attrs/copy'); process.exit(1); } const tb = fs.readFileSync('apps/web/src/components/viewer/viewer-toolbar.tsx','utf8'); if (!/data-testid=\"viewer-toolbar\"/.test(tb)) { console.error('viewer-toolbar testid missing'); process.exit(1); } const tools = ['select','place-node','notes','pen','highlighter','photo','video']; for (const t of tools) { if (!new RegExp('data-tool=\"' + t + '\"|id: \"' + t + '\"').test(tb)) { console.error('viewer-toolbar missing tool:', t); process.exit(1); } } const zc = fs.readFileSync('apps/web/src/components/viewer/zoom-controls.tsx','utf8'); if (!/data-testid=\"zoom-controls\"/.test(zc) || !/Zoom in/.test(zc) || !/Zoom out/.test(zc) || !/Fit page/.test(zc) || !/Fit width/.test(zc)) { console.error('zoom-controls missing buttons'); process.exit(1); } const wv = fs.readFileSync('apps/web/src/components/viewer/walkthrough-viewer.tsx','utf8'); if (!/data-testid=\"walkthrough-viewer\"/.test(wv) || !/ViewerTopBar/.test(wv) || !/FloorRail/.test(wv) || !/ViewerToolbar/.test(wv) || !/ZoomControls/.test(wv) || !/AssetCanvas/.test(wv) || !/Click anywhere on the floor plan to place a node/.test(wv)) { console.error('walkthrough-viewer missing composition'); process.exit(1); } const page = fs.readFileSync('apps/web/src/app/walkthroughs/[id]/page.tsx','utf8'); if (!/dynamic\\(/.test(page) || !/ssr: false/.test(page) || !/getWalkthroughDetails/.test(page) || !/notFound/.test(page) || !/WalkthroughViewer/.test(page) || /AppHeader/.test(page) || /searchParams/.test(page)) { console.error('page.tsx not properly rewritten'); process.exit(1); } console.log('OK Task 3 files'); " && npm --workspace=@walkthrough/web run typecheck && npm --workspace=@walkthrough/web run lint</automated>
  </verify>
  <done>
    - `floor-rail.tsx` derives entries (one per page for PDFs, one per asset for images), hides when `floors.length === 0`, has `data-testid="floor-rail"` + `data-testid="floor-thumb"` markers, has 32×40 thumbnail placeholder with format hint.
    - `viewer-toolbar.tsx` has all 7 tool buttons with `data-tool` attribute and aria-labels.
    - `zoom-controls.tsx` has Zoom in / Zoom out / Fit page / Fit width buttons; renders `{N}%` percent label.
    - `walkthrough-viewer.tsx` composes top bar + rail + toolbar + zoom + asset canvases; renders the place-node banner when activeTool === 'place-node'.
    - `apps/web/src/app/walkthroughs/[id]/page.tsx` is a thin RSC that fetches via `requireUser` + `getWalkthroughDetails`, renders `<WalkthroughViewer initialData={...} />` via `next/dynamic({ ssr: false })`.
    - `npm --workspace=@walkthrough/web run typecheck` and `lint` both exit 0.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Browser → Supabase signed URL fetch (PDF / HEIC / image) | Browser fetches the original asset bytes via a 24-hour signed URL. The URL is generated server-side per `signedAssetUrl` in `walkthroughs.ts:179-186`. |
| HEIC binary parsing in browser | `heic-decode` parses raw HEIC bytes from a fetch. The library is a thin wrapper over libheif WASM. |
| react-pdf rendering of untrusted PDFs | PDF.js parses raw PDF bytes from a signed URL fetch. PDFs may contain JavaScript actions or embedded files. |
| Inline title input value → renameWalkthroughAction | Untrusted user input crosses the Server Action boundary; sanitized server-side (trim + length cap + control-char strip). |
| Browser navigator.clipboard.writeText | The Copy link button writes a deep-link URL to the system clipboard. |
| Native `<dialog>` element | DOM-level modal — ARIA-modal enforced. Backdrop click closes. |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-02-04-01 | E (Elevation of privilege) | react-pdf rendering of untrusted PDFs (XSS via JS actions / embedded files) | mitigate | `<Page renderTextLayer={false} renderAnnotationLayer={false}>` disables both the text-selection layer and the annotation layer. PDF.js does NOT execute JavaScript actions in PDFs by default (they're disabled at the worker level — see PDF.js's `disableAutoFetch` and `disableJavaScript` options, both default-disabled in v5.6.x for the worker). Embedded-file extraction is not a feature we expose. The worker file is hosted from our own origin (`/pdf.worker.min.mjs`) — no CDN dependency. |
| T-02-04-02 | T (Tampering) | HEIC binary parsing in browser | mitigate | `heic-decode` runs entirely in main-thread JS (no Web Worker isolation). A maliciously-crafted HEIC could trigger a parser bug. **Trade-off accepted**: PROJECT.md "demo without embarrassment" + internal-use only — risk is the user uploads a malicious HEIC and crashes their own tab. The HeicRenderer's try/catch surfaces the error as `Couldn't decode HEIC: {message}` — failure is contained to that one tab. **Phase 6 hardening candidate**: move HEIC decode into a Web Worker (heic-decode supports it via `comlink` wrapper); track in `.continue-here.md`. |
| T-02-04-03 | S (Spoofing) | Signed URL leakage | accept | Signed URLs are 24-hour TTL (existing `signedAssetUrl` config). They do not leak to console, logs, or third-party domains. The viewer renders them in `<img src>` and `react-pdf <Document file>` — both stay within the page's same-origin XHR / fetch policy. |
| T-02-04-04 | E (Elevation of privilege) | renameWalkthroughAction without proper auth/RLS | mitigate | Action calls `requireUser()` first. The `.eq("owner_id", user.id)` clause AND Supabase RLS (`walkthroughs_owner_all`) defense-in-depth: a user can only rename walkthroughs they own. The action does not accept `owner_id` from the client. |
| T-02-04-05 | I (Information disclosure) | Inline title length | mitigate | Hard cap of 200 chars enforced server-side in `renameWalkthroughAction`. Defends against pathological lengths (DB column has no implicit cap; long titles would bloat list queries). |
| T-02-04-06 | T (Tampering) | Inline title control characters | mitigate | Server-side regex `/[\x00-\x1f]/` rejects the ASCII C0 control range (NUL, tab, newline, BEL, etc.). The character-class form `[\x00-\x1f]` covers the entire control range WITHOUT rejecting hyphens or other printable ASCII — early drafts wrote `[-\x1f]` which collapsed to "hyphen OR \x1f" and would reject every legitimate name containing a hyphen (e.g. real customer name `"Collier NYC - 120 East 23rd Street"` cited in CONTEXT.md `<canonical_refs>`). The fix is exercised by Vitest cases in `apps/web/src/app/actions.test.ts` that assert the action ACCEPTS `"Collier NYC - 120 East 23rd Street"` and REJECTS strings containing `\x07` (BEL) and `\x09` (tab). The browser `<input type="text">` already strips most controls client-side; this is defense in depth for clients calling the action directly. |
| T-02-04-07 | E (Elevation of privilege) | Native `<dialog>` ESC-to-close | accept | Browsers default-fire the `cancel` event on Escape, which closes the dialog. The component's `onClose` prop is wired to the `onClose` HTML event. No security issue — this is intended UX. |
| T-02-04-08 | S (Spoofing) | inviteViewerAction CSRF | mitigate | Server Action via `<form action={...}>` — Next 16 enforces Origin header check + same-origin POST. `inviteViewerAction` is the existing legacy action which already validates `requireUser()`. |
| T-02-04-09 | I (Information disclosure) | Clipboard write of read-only link | accept | The link is the deep-link `/walkthroughs/<id>` URL — protected by RLS on the recipient's session. Phase 2 has no expiry on this URL (Phase 6 + v2 SHARE-01/02 add expiry). User-initiated copy is the standard browser permission model. |
| T-02-04-10 | D (Denial of service) | Unbounded PDF page count | accept | A 1000-page PDF would render 1000 `<Page>` elements. The Discretion item recommends virtualizing >20 pages — for Phase 2 demo bar (1-5 pages typical), this is accepted. Mark as Phase 6 follow-up if real users upload massive PDFs. |
| T-02-04-11 | E (Elevation of privilege) | window.dispatchEvent of `walkthrough.renamed` | accept | Same as Plan 03: in-window only; no postMessage exposure. |
</threat_model>

<verification>
1. `npm --workspace=@walkthrough/web run typecheck` exits 0.
2. `npm --workspace=@walkthrough/web run lint` exits 0.
3. `grep -nR "data-testid=" apps/web/src/components/viewer/` finds at minimum 13 testid markers (one per component file).
4. `grep -nR "GlobalWorkerOptions.workerSrc" apps/web/src/components/viewer/` finds exactly 1 occurrence — in `pdf-renderer.tsx` only.
5. `grep -nR "await import(\"heic-decode\")" apps/web/src/components/viewer/` finds exactly 1 occurrence — in `heic-renderer.tsx`.
6. `grep -nR "import.*heic-decode" apps/web/src/` (without the `await`) finds zero static imports — confirming the chunk-split (Pitfall 5).
7. `grep -nR "renameWalkthroughAction" apps/web/src/` finds the action definition + the InlineTitle consumer.
8. Build output check (deferred to Plan 05): `npm --workspace=@walkthrough/web run build && find apps/web/.next/static/chunks -name '*.js' -exec sh -c 'grep -l "libheif\\|heic_decode" "$1" 2>/dev/null && echo "$1"' _ {} \;` — should find ≥1 chunk that's NOT `app/...` or `main-*.js`.
</verification>

<success_criteria>
- Visiting `/walkthroughs/<id>` while authed renders the dark-theme viewer (top bar with inline title + meta + saved indicator + Share button; floor rail (200px) when ≥1 floor, hidden when zero; floating toolbar with 7 buttons; floating zoom controls).
- PDF assets render via `react-pdf` with workerSrc from `/pdf.worker.min.mjs` — no SSR errors, no Turbopack worker errors.
- Multi-page PDFs show one rail entry per page (FMT-03 / D-11) with page count derived from `pdf.numPages` at render time (no schema change).
- PNG/JPG/JPEG assets render directly via `<img unoptimized>` semantics; one rail entry each.
- HEIC assets decode lazily via `await import("heic-decode")` inside `useEffect` — no static import, no main-bundle weight.
- Clicking a rail entry smooth-scrolls the canvas to the corresponding page (PDF) or asset (image).
- Zoom controls (`+`, `−`, fit-page, fit-width) update `react-pdf` `<Page scale={...}>` — page does not jump or break on zoom change. Percent label reflects current scale.
- Inline title saves on blur or Enter via `renameWalkthroughAction` (returns `{ ok, reason }` — no redirect roundtrip), Escape reverts. On success, the saved indicator updates `saved just now` → ages via 30s tick → `saved {N} min ago`.
- Tab pill name updates on rename via the `walkthrough.renamed` window event Plan 03 listens for.
- Share modal opens via the Share button — uses native `<dialog>` + `showModal()`, has invite-by-email form (existing `inviteViewerAction`) AND Copy link button (`generateReadOnlyShareLinkAction` + `navigator.clipboard.writeText`). Copy: "Share walkthrough", "Invite by email", "Send invite", "Read-only link", "Copy link", "Link copied to clipboard."
- Recording dot is HIDDEN per D-14 — no placeholder element ships in Phase 2.
- Done button DOES NOT EXIST per D-04 — neither does a back arrow.
- Place-node tool activation shows the mode banner `Click anywhere on the floor plan to place a node` (Phase 3 wires the actual placing).
- All `format` switches include `default: throw new RangeError(...)` arms (Phase 1 anti-pattern).
- `npm --workspace=@walkthrough/web run typecheck` and `lint` both exit 0.
</success_criteria>

<output>
After completion, create `.planning/phases/02-web-viewer-shell-format-support/02-04-SUMMARY.md` recording:
- The exact `react-pdf` and `pdfjs-dist` versions resolved (paste from `apps/web/package-lock.json` or `npm list`).
- The list of 13 new viewer files with their testid markers.
- The dynamic-import structure (`asset-canvas.tsx` → `next/dynamic({ ssr: false })` → `pdf-renderer.tsx` with `GlobalWorkerOptions.workerSrc` set inline).
- Any drift from RESEARCH.md §Pattern 2/3 (e.g., if the `<Page renderTextLayer/AnnotationLayer>` toggles are different from what's specified).
- The simplification taken on `onFitPage` / `onFitWidth` (Phase 2 sets fixed scale values; true container-aware math is Phase 3).
- The deferred items: per-page node-count filtering (waits for Phase 6 CONC-04 schema swap), real PDF thumbnails in the rail, IntersectionObserver-driven `activePageKey`.
</output>
</content>
</invoke>