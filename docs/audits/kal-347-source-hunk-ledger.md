# KAL-347 PDF export source-hunk ledger

Source reviewed: `62684cdb60b540627bd08d244b0b327094803e38`. It was not cherry-picked. KAL-347 is based on exact KAL-346 commit `f28aa08fc64a12a41d45cfbb14f9e41be05bc2da`.

| Source hunk | Disposition | Reason |
| --- | --- | --- |
| `pdf-export-button.tsx` and tests | Ported, rewritten | Non-readonly control now renders only for the exact active permitted viewer and exact active PDF floor. |
| `use-pdf-export.ts` | Ported, rewritten | Removed `floors[0]` fallback and lazy-prop snapshot. Uses one confirmed RLS-protected Supabase query for the exact walkthrough/floor and aborts on switch/unmount. One 30-second deadline covers snapshot, source fetch/stream, worker bake, and download handoff. The heavy export graph is dynamically imported only after click. |
| `assemble-floor-export.ts` and tests | Ported, rewritten | Consumes the confirmed flat snapshot, rejects mixed floor identity, and fails closed on unsupported geometry. |
| `annotation-mapping.ts` and tests | Ported, rewritten | Uses the KAL-346 canonical geometry. Line remains `/Line`; arrow, transformed rectangle, and transformed ellipse use exact stored `/Ink` paths rather than distorted native approximations. Pen/highlighter centerline segments remain `/Ink`. |
| Outline-hole mapping | Rejected safely | Native `/Polygon` cannot encode holes. Hole-bearing partial erases stop export with a truthful message instead of silently filling holes. Multiple no-hole polygons use deterministic part names. |
| `coordinate-space.ts` and tests | Ported, corrected | Computes pdf.js `page.view` as the positive CropBox/MediaBox intersection (MediaBox fallback for an empty intersection), preserves its origin, and matches `PageViewport.convertToPdfPoint` at 0/90/180/270. |
| `adapters.ts` and tests | Ported, hardened | Native writer remains type-specific. CSS pixels convert to PDF points at 96px/in to 72pt/in. Adapter throw/null fails the whole export; no partial PDF is returned. |
| `native-annotation-dedupe.ts` and tests | Ported, rewritten | Removed loose object-number parsing. Only exact `/NM` equality can replace a saved annotation. Ordinary native source annotations are preserved. |
| Imported-edit removal/tombstone lane | Deferred | KAL-344 is related, not an ancestor of this branch, and exact confirmed imported-edit state is unavailable here. No imported overlay is re-emitted or removed. Reconcile only after an exact KAL-344 rebase. |
| `bake-annotations.ts` and read-back tests | Ported, hardened | Removed `ignoreEncryption`; uses the exact `EncryptedPDFError` contract, rejects malformed/encrypted input, scans native `/Annots` across every page before mutation, lexically preflights direct/compressed objects and xref metadata before parse, and enforces source/page/native/generated/point/output limits. The pinned uncompressed writer's exact size computation rejects oversized output before its buffer allocation. No hard JavaScript heap cap is claimed. |
| `bake-in-worker.ts`, `pdf-export.worker.ts`, and tests | Added | pdf-lib parse/write runs off the main thread. Viewer switch, unmount, total timeout, worker error, message error, malformed response, and post failure terminate the worker and release listeners/timers. Bake timeout is 15 seconds inside the 30-second total deadline. |
| `download-export.ts`, deadline helper, and tests | Ported, rewritten | Source response is streamed with a hard byte cap before joined allocation. Bodies/readers are canceled on failure, oversize, viewer abort, and total timeout, including a never-ending stream. Local Blob only; transient anchor removed and object URL revoked after a WebKit-safe 1 second lease. Source buffer transfers to the worker instead of being copied again. |
| `export-annotation.ts`, `pdf-export-shared.ts`, `index.ts` | Ported, hardened | Removed random identity fallback. `/NM` names are deterministic and required. |
| `pdf-read-back.test-helper.ts` | Ported, expanded | Reads geometry, identity, opacity, and border width from generated PDFs. |
| `viewer-top-bar.tsx`, `walkthrough-viewer.tsx` export hunks | Ported, rewritten | Pass exact `activeSheetEntry.floorId`; no string split or first-floor fallback. Readonly and inactive cached viewers expose no export control. |
| `viewer-toolbar.tsx` source changes | Present through KAL-346, no KAL-347 edit | Source changes are shape/history ownership and already reconciled by KAL-346. |
| Authenticated `/api/floor-assets/[assetId]/file` route and tests | Present on base, no KAL-347 edit | Current base already has the authoritative authenticated/RLS-gated streaming route with private caching, ranges, timing, and no rejected in-memory limiter. Export consumes it; route ownership remains untouched. |
| `floor-asset-proxy-url.ts` and tests | Ported | Client-safe FNV-1a storage-path versioning means replacement bytes on the same floor-asset ID get a new private proxy URL. |
| `storage-urls.ts` extraction/re-export hunk | Ported | Re-exports the client-safe helper for server callers while keeping `next/headers` and the Supabase server client out of the export button bundle. |
| `pdf-lib` dependency | Ported, pinned | Exact `1.17.1`, not a range. MIT license. npm publish timestamp: 2021-11-06T22:29:49.065Z. No newer npm release exists as of this audit. Runtime license: `node_modules/pdf-lib/LICENSE.md`. |

## Bounded export contract

- Source: 40 MiB, streamed before allocation.
- Pages: 400.
- Confirmed saved annotations: 750.
- Generated native objects: 1,000.
- Annotation points: 100,000.
- Confirmed snapshot JSON: 8 MiB.
- Output: 80 MiB.
- Bake time: 15 seconds in a terminate-able worker.
- Total export time: 30 seconds from confirmed-snapshot start through download handoff. Timeout aborts the fetch/stream and terminates the worker.
- Declared compressed ObjStm members: 20,000, checked before pdf-lib parse (including PDF name escapes).
- Total direct objects plus declared ObjStm members: 50,000.
- Xref entries: 50,000, checked through direct `/Size` and `/Index` metadata.
- Decoded structural ObjStm/XRef bytes: 16 MiB cumulatively. Structural streams support no filter or one FlateDecode filter; unsupported or indirect structural metadata is rejected.
- Native source annotations: 10,000 across the entire document, checked before mutation even for an empty saved snapshot.

JavaScript in a browser cannot enforce a hard heap ceiling around pdf-lib. This
implementation does not claim one. It bounds source bytes, pages, lexical
indirect-object and xref counts, decoded structural streams, native annotations,
generated objects/points, output bytes, worker bake duration, and total pipeline
duration. Stream chunks are bounded before joining; the source buffer transfers
to the worker; worker termination reclaims an over-time parse/write; the pinned
writer's exact output size is checked before output allocation; and the exact
output buffer is handed to Blob without another full-size slice when possible.

## Known safe limitations

- Encrypted PDFs are rejected.
- Structural streams with unsupported filters, non-null decode parameters, or indirect structural metadata are rejected before parsing.
- Hole-bearing erased outlines are rejected until an appearance-stream/even-odd writer exists.
- Imported PDF annotation edits/deletes remain deferred until exact KAL-344 state is in the branch.
- Export is local-only and never uploads or mutates the canonical source PDF.
