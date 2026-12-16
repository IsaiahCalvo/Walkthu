# Media, Audio, PDFs, and Shares from Cloudflare R2 (KAL-547)

Supabase charges for every byte downloaded from Storage past the plan's
allowance, and playing a recording, loading node photos, or opening/exporting
a PDF downloads the whole file. Cloudflare R2 charges nothing for downloads. So
reads can use a copy in R2 while Supabase keeps doing everything else: sign-in,
the database, uploads, and the decision about who may read which file. Survey
has run the same setup for PDFs since October 2026 (Survey `docs/PDF-R2.md`).

## How it works

1. Uploads go to Supabase Storage exactly as before (web and mobile). Storage
   stays the home of every file; R2 only holds copies.
2. When the server serves or signs a read for a PDF, photo/video/icon media
   (`createStorageUrlSigner`, `getSignedReadUrlForMediaAssetAction`,
   `getSignedReadUrlForRecordingAction`, drawing revisions, or
   `/api/floor-assets/[assetId]/file`), it first checks access with the user's
   own Supabase client and signs the path there (`storage.objects` RLS). For
   public share links (`/api/shared/[token]/asset`), it first validates the
   share token via `get_public_share_walkthrough` and confirms the path belongs
   to that share's bundle. A path that fails access checks never reaches R2.
3. It then asks `public.r2_read_status` (one call for a batch of paths) whether
   R2 holds a copy whose source ETag and size still match `storage.objects`.
   - Yes: it reserves the reads the link or proxy fetch can cause under the cap
     and hands out a presigned R2 link with the same lifetime as the Supabase
     one (or fetches directly from R2 on server-side proxy routes).
   - No: it copies the file into R2 after the response (Next `after()` or
     Cloudflare Pages `context.waitUntil()`) and falls back to Supabase Storage
     this time.
   - A request starts at most four copies, smallest first, one after
     another (`MAX_BACKGROUND_COPIES_PER_REQUEST`). A walk's details can list
     100+ uncopied files, and starting them all at once ran past Cloudflare's
     50 subrequests per request, so no copy landed (KAL-944). The server
     routes that download the bytes anyway (`downloadStorageBlobViaR2`: page
     previews, transcripts, walk packages) copy those same bytes instead of
     downloading the file from Supabase a second time.
   - A file under a version folder (`.../v3/...`) never changes in place, so
     its R2 link is signed for the start of the current window of one link
     lifetime and lives two: every open in that window gets the same URL and
     the browser reuses what it already downloaded.
   - On Vercel, when the platform gives no `waitUntil`, the handler waits for
     this work after it has sent the response, so a copy is not cut off
     halfway (`vercel-handler.ts`).
4. Anything else (R2 off, not configured, over the cap, a status answer slower
   than 1.5 s, an upstream R2 fetch error on a proxy route, or any exception)
   and Supabase Storage serves the file exactly as before.

A file rewritten in place gets a new ETag, so its old copy is never served and
a new one is made on the next read. A deleted or moved file with a copy lands
in `public.r2_object_deletes` (trigger on storage.objects), and the daily
`/api/internal/audio-cleanup` cron deletes the R2 copy and re-applies the
bucket's CORS rule.

Code: `apps/web/src/lib/r2/` (`r2-client.ts` S3 signing with fetch + Web
Crypto, no SDK; `r2-reads.ts`; `r2-miss.ts`; `r2-sweep.ts`), migration
`supabase/migrations/20261112180000_kal_547_r2_read_copies.sql`, rollback in
`supabase/contract/`. Tests sit beside the code.

Covered: PDFs (viewer, refresh, drawing revisions, `.kvjob` walk packages, and
`/api/floor-assets/[assetId]/file` PDF export/fallback proxy), node
photos/videos/icons (`createStorageUrlSigner` and
`getSignedReadUrlForMediaAssetAction`), audio recordings
(`getSignedReadUrlForRecordingAction` and the transcription worker's
server-side audio download), first-page JPEG preview thumbnails
(`/api/walkthroughs/[id]/first-page-preview` and
`/api/floor-assets/[assetId]/preview`), transcript text downloads, and public
share links (`/api/shared/[token]/asset` for shared PDFs, photos, videos, and
audio).

## Setting it up

Owner, once:

1. Make a Cloudflare account and turn on R2 (it asks for a card; the first
   10 GB stored is free and downloads are always free).
2. Create a bucket, e.g. `walkthru-files`. Keep it private (no public access).
3. Create an R2 API token with **Object Read & Write** on that bucket only.
   Note the Access Key ID, Secret Access Key and the account's S3 endpoint
   (`https://<account id>.r2.cloudflarestorage.com`).
4. Apply the migration to the Supabase project.
5. In Vercel (Production), set `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY`, and redeploy.
6. Run the cleanup cron once (or wait for 03:00 UTC). Its answer's
   `r2.cors: "set"` proves the four secrets work and the bucket accepts
   browser reads.
7. Set `R2_READS=on` and redeploy. The first read of each file still comes
   from Supabase; the next ones come from R2.

Turning it off: set `R2_READS` to anything else and redeploy. Reads go
straight back to Supabase. The cron keeps deleting copies of deleted files as
long as the four R2 values stay set.

## Never past the free tier

R2 bills the card on file once a month passes 10 GB stored, 1 million Class A
operations (writes) or 10 million Class B operations (reads), and Cloudflare
has no spending cap. The free tier is per Cloudflare account, and Survey,
Walkthru and Plot share one account, so the three apps split 80% of it:
Survey gets 5 GB / 500,000 Class A / 5,000,000 Class B, and Walkthru and Plot
get 1.5 GB / 150,000 / 1,500,000 each. Walkthru keeps its own cap, in Postgres:

- Every R2 operation is reserved first (`public.r2_reserve`,
  `public.r2_claim_copy`), refused at Walkthru's share: 1.5 GB stored,
  150,000 Class A and 1,500,000 Class B over a rolling 31 days.
- A signed link is charged as the most reads it can cause: the file in
  256 KB range requests plus a few. A copy is one write, or start + 8 MB parts
  + finish. Deletes are free.
- Past the cap, reads use Supabase. To change the caps, change
  `public.r2_limits()` in a new migration, and keep the three apps' shares
  under the account's free tier together.
