# KAL-346 source-hunk ledger

Source `62684cdb60b540627bd08d244b0b327094803e38` is audit-only. Nothing was cherry-picked.

| Source path/hunk | Disposition |
| --- | --- |
| `app/actions/annotation-actions.ts` shape validation/marker | Replaced by exact reviewed KAL-352 commit `d767cee`, integrated as an ancestor. Final shapes pass its strict normalizer before persistence. |
| `app/actions/annotation-actions.ts` caller-supplied row id/revive | Rejected. It bypassed the atomic KAL-351 CAS receipt contract and could duplicate or revive stale rows. KAL-352 replaces it. |
| `selection/stroke-selection-layer.tsx` special shape renderer | Adapted. Canonical centerline geometry already renders and hit-tests in KAL-345; the KAL-352 marker remains metadata. |
| `selection/stroke-selection-model.ts` marker preservation | Adapted. Existing whole-stroke spread preserves marker while canonical multi-segment geometry transforms. |
| `selection/stroke-selection-model.test.ts` shape transform coverage | Added for line, arrow, rectangle, and ellipse markers. |
| `selection/use-stroke-transform-actions.ts` history callbacks | Rejected in source form. It used per-row non-atomic writes. Replaced by confirmed-state CAS replay integration after KAL-352. |
| `stroke-layer/annotation-history.ts` and test | Reimplemented. Confirmed-only generic commands, authoritative replay replacement, exact walkthrough identity, 100-command/512-KB-command/4-MB-total caps. |
| `stroke-layer/shape-geometry.ts` and test | Reimplemented. Finite canonical centerline geometry; pixel-space constraints; whole-shape page fitting; reverse drag; strict KAL-351/KAL-352 payload bounds. |
| `stroke-layer/stroke-layer-model.ts` and test | Adapted. Shape live state produces strict canonical marked payloads and preserves confirmed server payloads. |
| `stroke-layer/stroke-layer.tsx` and test | Reimplemented against KAL-345's active-viewer, selection, transform, and partial-erase architecture. No source orchestration copied. |
| `stroke-layer/undo-command-bus.ts` | Rejected as raw global events. Final wiring uses typed exact-walkthrough events and fails closed without the active provider. |
| `stroke-layer/use-annotation-history-actions.ts` and test | Reimplemented on KAL-352's atomic batch create/update/delete/restore CAS. Replay is optimistic with full rollback, authoritative reconciliation, receipt-safe retry, and stale-command dropping. |
| `stroke-layer/use-eraser-drag.ts` and test | Superseded by KAL-345 canonical geometry erasing and budgets. Partial fragmentation intentionally clears shape metadata. |
| `stroke-layer/use-live-stroke-state.ts` | Adapted. Shape drags retain only origin/current point and finalize exactly once outside React state updaters. |
| `stroke-layer/use-stroke-annotation-actions.ts` | Source history callbacks rejected. Replacement uses deterministic KAL-352 create IDs/receipts, a shared mutation gate, and records history only from authoritative success rows. |
| `stroke-layer/use-undo-stack.ts` and test | Reimplemented. Serialized replay, busy commit rejection, failure parking, stale replay dropping, epoch invalidation, active-viewer scoping, bounded memory. |
| `viewer-hotkeys.ts` | Reimplemented. Shape shortcuts and editable-safe Cmd/Ctrl-Z, Shift-Z, and Y drive exact-active-viewer replay. |
| `viewer-toolbar.tsx`, shape/style/read-only tests | Shape tools ported and adapted to current selected-stroke style UI. Typed, exact-viewer undo/redo controls fail closed without a provider and hide in read-only mode. |
| `viewer-toolbar-undo-redo.test.tsx` | Reimplemented against the typed command bus, including exact-viewer, busy, no-provider, and read-only behavior. |
| `viewer-top-bar.tsx`, `walkthrough-viewer.tsx` | Rejected for KAL-346. Their source hunks only wired PDF export, owned by KAL-347. |
| `pdf-export-button*`, `use-pdf-export.ts`, `lib/pdf-export/**` | Deferred wholesale to KAL-347. |
| All rate-limit/auth/share/AI/proxy/package hunks in `62684cd` | Rejected for KAL-346 as unrelated and explicitly out of scope. |

KAL-352 exact reviewed commit `d767cee0e204b974401d5dc32e02e058aadf3a52` is an ancestor of this worktree.
