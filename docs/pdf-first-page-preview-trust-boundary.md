# PDF first-page preview trust boundary

The authenticated upload UI renders page 1 with PDF.js, encodes a bounded JPEG,
and uploads it with the source PDF. Browser-flow and encoder tests cover that
normal path. The server independently verifies ownership, the source/preview
relationship, JPEG framing, dimensions, and the 300 KiB/1280 px bounds before
activation.

The current Vercel Node runtime has no installed deterministic PDF rasterizer.
Therefore the server cannot prove that an otherwise valid JPEG contains pixels
from the linked PDF. A hostile authenticated writer could substitute an
unrelated bounded JPEG. This is an integrity limitation, not an authorization
bypass: RLS and server actions still scope both objects to the writer's
walkthrough, and previews are private no-store responses.

Trusted backfill runs outside Vercel with `pdftoppm` and derives the preview
from the stored source. Closing the residual client-integrity gap would require
a trusted asynchronous raster job or a supported server-side PDF renderer; a
second client-supplied claim would not provide meaningful proof.
