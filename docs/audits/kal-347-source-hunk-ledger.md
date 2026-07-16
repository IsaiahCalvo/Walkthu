# KAL-347 PDF export source-hunk ledger

Source reviewed: `62684cdb60b540627bd08d244b0b327094803e38`. It was not cherry-picked. KAL-347 is based on exact merged master `afdbea4e06ad481356315840e1fdaadf9375af85`.

| Source hunk | Disposition | Reason |
| --- | --- | --- |
| `pdf-export-button.tsx` and tests | Ported, rewritten | Non-readonly control now renders only for the exact active permitted viewer and exact active PDF floor. |
| `use-pdf-export.ts` | Ported, rewritten | Removed `floors[0]` fallback and lazy-prop snapshot. Uses authenticated GET streams for confirmed RLS-protected saved-annotation and imported-edit queries in the exact walkthrough/floor/asset/canonical-source identity, with viewer-switch guards. The queries are sequential and consume one shared raw-response byte budget; a saved-snapshot failure never starts the imported query. `source_asset_id ?? asset.id` matches the persisted mutation/RLS invariant `coalesce(asset.source_asset_id, asset.id)`. One 30-second deadline covers snapshots, source fetch/stream, worker bake, and download handoff. The heavy export graph is dynamically imported only after click. |
| `assemble-floor-export.ts` and tests | Ported, rewritten | Consumes the confirmed flat snapshot, rejects mixed floor identity, and fails closed on unsupported geometry. |
| `annotation-mapping.ts` and tests | Ported, rewritten | Uses the KAL-346 canonical geometry. Line remains `/Line`; arrow, transformed rectangle, and transformed ellipse use exact stored `/Ink` paths rather than distorted native approximations. Pen/highlighter centerline segments remain `/Ink`. |
| Outline-hole mapping | Rejected safely | Native `/Polygon` cannot encode holes. Hole-bearing partial erases stop export with a truthful message instead of silently filling holes. Multiple no-hole polygons use deterministic part names. |
| `coordinate-space.ts` and tests | Ported, corrected | Computes pdf.js `page.view` as the positive CropBox/MediaBox intersection (MediaBox fallback for an empty intersection), preserves its origin, and matches `PageViewport.convertToPdfPoint` at 0/90/180/270. |
| `adapters.ts`, `appearance-stream.ts`, and tests | Ported, hardened | Native writer remains type-specific. Every generated annotation has a resolvable normal `/AP`, Print `/F`, and stroke-padded, page-clamped `/Rect`; rectangle/ellipse `/RD` records the actual clamped inset in PDF left/top/right/bottom order. CSS pixels and the arrowhead minimum convert to physical PDF points after inherited `/UserUnit` normalization. Adapter throw/null fails the whole export; no partial PDF is returned. |
| `native-annotation-dedupe.ts` and tests | Ported, rewritten | Removed loose object-number parsing. Only exact `/NM` equality can replace a saved annotation. Imported edits use exact PDF.js indirect-ref identity, never `/NM` or loose object-number matching. Ordinary native source annotations are preserved. |
| Imported-edit removal/tombstone lane | Implemented, bounded | Exact RLS-confirmed imported state is loaded for the active walkthrough/floor/asset/source asset. Hidden edits remove one exact matching indirect annotation reference for every controlled subtype; an already-absent ref is an idempotent no-op, while duplicate refs fail closed. Visible rotation-0 `Square` and `Circle` edit the original object in place only when `/AP /N` is a Form XObject with a finite, positive BBox; `/AP` remains attached, `/Rect` is updated, stale `/RD` is deleted, and Print `/F` is set. No overlay or duplicate is emitted. |
| Imported visible subtype/rotation disposition | Fail closed outside exact lane | Visible `FreeText`, `Highlight`, `Ink`, `Line`, `Polygon`, `PolyLine`, `Redact`, `Squiggly`, `Stamp`, `StrikeOut`, and `Underline` edits are unsupported. Every nonzero rotation is unsupported, including `Square`/`Circle`. Missing or stateful normal appearances and synthetic/direct PDF.js IDs are unsupported. Each case fails before Blob/download with a truthful error; no stale `/AP` or geometry-only success is returned. |
| `bake-annotations.ts` and read-back tests | Ported, hardened | Removed `ignoreEncryption`; uses the exact `EncryptedPDFError` contract, rejects malformed/encrypted input, scans native `/Annots` across every page before mutation, lexically preflights direct/compressed objects and xref metadata before parse, and enforces source/page/native/generated/point/output limits. Generated-object accounting includes each annotation and its appearance stream. PDF.js independently reads geometry, appearances, Print flags, and non-1 `/UserUnit` output. The pinned uncompressed writer's exact size computation rejects oversized output before its buffer allocation. No hard JavaScript heap cap is claimed. |
| `bake-in-worker.ts`, `pdf-export.worker.ts`, and tests | Added | pdf-lib parse/write and imported-edit matching run off the main thread. Confirmed imported edits cross the worker boundary with the source buffer. Viewer switch, unmount, total timeout, worker error, message error, malformed response, and post failure terminate the worker and release listeners/timers. Bake timeout is 15 seconds inside the 30-second total deadline. |
| `download-export.ts`, deadline helper, and tests | Ported, rewritten | Source response is streamed with a hard byte cap before joined allocation. Bodies/readers are canceled on failure, oversize, viewer abort, and total timeout, including a never-ending stream. Local Blob only; transient anchor removed and object URL revoked after a WebKit-safe 1 second lease. Source buffer transfers to the worker instead of being copied again. |
| `export-annotation.ts`, `pdf-export-shared.ts`, `index.ts` | Ported, hardened | Removed random identity fallback. `/NM` names are deterministic and required. |
| `pdf-read-back.test-helper.ts` | Ported, expanded | Reads geometry, identity, opacity, border width, flags, and normal appearance presence from generated PDFs. PDF.js operator-list assertions prove the retained imported `Square`/`Circle` appearance is projected into the edited rectangle. |
| `viewer-top-bar.tsx`, `walkthrough-viewer.tsx` export hunks | Ported, rewritten | Pass exact `activeSheetEntry.floorId`; no string split or first-floor fallback. Readonly and inactive cached viewers expose no export control. |
| `viewer-toolbar.tsx` source changes | Present through KAL-346, no KAL-347 edit | Source changes are shape/history ownership and already reconciled by KAL-346. |
| Authenticated `/api/floor-assets/[assetId]/file` route and tests | Present on base, no KAL-347 edit | Current base already has the authoritative authenticated/RLS-gated streaming route with private caching, ranges, timing, and no rejected in-memory limiter. Export consumes it; route ownership remains untouched. |
| `floor-asset-proxy-url.ts` and tests | Ported | Client-safe FNV-1a storage-path versioning means replacement bytes on the same floor-asset ID get a new private proxy URL. |
| `storage-urls.ts` extraction/re-export hunk | Ported | Re-exports the client-safe helper for server callers while keeping `next/headers` and the Supabase server client out of the export button bundle. |
| `pdf-lib` dependency | Ported, pinned | Exact `1.17.1`, not a range. MIT license. npm publish timestamp: 2021-11-06T22:29:49.065Z. No newer npm release exists as of this audit. Runtime license: `node_modules/pdf-lib/LICENSE.md`. |

## Bounded export contract

- Source: 40 MiB, streamed before allocation.
- Pages: 400.
- Confirmed saved annotations plus imported edits: 750 total.
- Generated native indirect objects: 1,000. Current writer uses two per annotation (annotation plus appearance), so at most 500 generated annotations; the confirmed snapshot preflight rejects 501 before worker transfer.
- Annotation points: 100,000.
- Authenticated saved/imported REST response bytes: 8 MiB combined. Both GET bodies stream sequentially through the same remaining-byte budget; an over-cap chunk is rejected and the reader canceled before that chunk is retained. Normalized state is checked again before worker transfer.
- Output: 80 MiB.
- Bake time: 15 seconds in a terminate-able worker.
- Total export time: 30 seconds from confirmed-snapshot start through download handoff. Timeout aborts the fetch/stream and terminates the worker.
- Declared compressed ObjStm members: 20,000, checked before pdf-lib parse (including PDF name escapes).
- Total direct objects plus declared ObjStm members: 50,000.
- Xref entries: 50,000, checked through direct `/Size` and `/Index` metadata.
- Decoded structural ObjStm/XRef bytes: 16 MiB cumulatively. Structural streams support no filter or one FlateDecode filter; unsupported or indirect structural metadata is rejected.
- Raw native source `/Annots` entries: 10,000 across the entire document, checked before every mutation, dedupe, or hidden imported tombstone. Tombstones cannot reduce this hostile-source parsing/matching bound.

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
- Visible imported edits are limited to rotation-0 `Square`/`Circle` with one resolvable normal appearance stream. Other visible subtypes, every nonzero rotation, missing/stateful appearances, and synthetic/direct source IDs fail before download.
- Hidden imported edits support every controlled subtype through exact indirect-ref removal. An absent exact ref is idempotent; duplicate exact refs fail closed.
- Export is local-only and never uploads or mutates the canonical source PDF.

## Pending production QA

- PDF.js provides the current independent test read-back. PDFium open/read-back remains pending and must pass before KAL-347 closeout.
- Two cached viewers have automated isolation/abort coverage. The production deployment's two-viewer export flow still needs in-app browser QA before KAL-347 closeout.
