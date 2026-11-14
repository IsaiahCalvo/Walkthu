# PDF first-page preview trust boundary

The authenticated upload UI renders page 1 with PDF.js, encodes a bounded JPEG,
and uploads it with the source PDF. Browser-flow and encoder tests cover that
normal path. The server independently verifies ownership, the source/preview
relationship, JPEG framing, dimensions, and the 300 KiB/1280 px bounds. A
service-only attestation binds that validation to the exact Storage object ID
and update timestamp. Finalization and rollout activation reject missing or
stale attestations. Finalized preview rows and objects are immutable to
authenticated clients.

The current Vercel Node runtime has no installed deterministic PDF rasterizer.
Therefore the server cannot prove that an otherwise valid JPEG contains pixels
from the linked PDF. A hostile authenticated writer could substitute an
unrelated bounded JPEG. This is an integrity limitation, not an authorization
bypass: RLS and server actions still scope both objects to the writer's
walkthrough, and previews are private responses (never stored by shared caches).

Trusted backfill runs outside Vercel with `pdftoppm` and derives the preview
from the stored source. Closing the residual client-integrity gap would require
a trusted asynchronous raster job or a supported server-side PDF renderer; a
second client-supplied claim would not provide meaningful proof.

## Zero-downtime rollout

1. Apply `20260715045624_kal_360_persisted_pdf_first_page_previews.sql`. It is
   additive and leaves preview enforcement off.
2. Deploy the web app. Before PostgREST sees the new combined RPCs, only an
   exact `PGRST202` falls back to the legacy source-only PDF flow. Other errors
   remain failures.
3. Wait for legacy pending PDF scaffolds to finish or cancel. Previewless
   rollout-era PDF scaffolds remain cancelable before enforcement.
4. Run `node scripts/backfill-pdf-first-page-previews.mjs` to inspect the dry
   run, then rerun with `--apply`. It validates and attests existing previews,
   renders missing/invalid ones, and sends ambiguous failed uploads to the
   durable cleanup outbox. Rerun the dry run and require zero remaining work.
5. Call `public.activate_pdf_first_page_preview_enforcement()` as the service
   role. Activation atomically refuses missing/duplicate metadata, missing
   preview objects, missing/stale byte attestations, or pending legacy
   scaffolds.

Activation is the cutover. After it succeeds, generic PDF scaffold RPCs reject
new work and every active PDF must retain exactly one persisted preview. Tabs
opened before cutover can fail safely and should retry from a fresh upload.

For an emergency application rollback after activation, first disable the
singleton rollout row in a database-owner transaction, setting
`enforce_previews = false` and `enforced_at = null`; then roll back the app.
Take a database backup before migration, record dry-run/apply output, and do
not delete backfilled rows or objects during rollback. Do not leave enforcement
disabled after the compatible app is restored.
