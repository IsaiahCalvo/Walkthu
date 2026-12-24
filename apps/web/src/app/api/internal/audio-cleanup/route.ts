import {
  cleanupExpiredAudioUploadReservations,
} from "@/lib/supabase-audio-upload-finalization";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  purgeDeletedAudioRecordings,
  purgeDeletedWalkthroughs,
} from "@/lib/walkthrough-deletion-cleanup";
import {
  purgeExistingFloorUploadObjects,
  purgePdfPreviewObjects,
} from "@/lib/floor-asset-object-cleanup";
import { purgeDeletedMediaFiles } from "@/lib/deleted-media-file-cleanup";
import { softDeleteOrphanMediaRows } from "@/lib/orphan-media-cleanup";
import { r2ConfigFromEnv } from "@/lib/r2/r2-client";
import { sweepR2Copies } from "@/lib/r2/r2-sweep";
import { endStaleRecordings } from "@/lib/stale-recordings";

export const maxDuration = 60;

// Batch sizes per run. On Cloudflare's free Workers plan one invocation may
// make only 50 outside requests, so set CLEANUP_PROFILE=small there: each run
// then does one small batch, and the walkthru-cron Worker calls this route
// again until the backlog is drained (workers/cron).
const CLEANUP_PROFILES = {
  full: { maxBatches: 5, reservation: 100, recording: 25, walkthrough: 10, floorAsset: 25 },
  small: { maxBatches: 1, reservation: 10, recording: 3, walkthrough: 1, floorAsset: 3 },
} as const;

export function cleanupProfile(env: { CLEANUP_PROFILE?: string } = process.env) {
  return env.CLEANUP_PROFILE === "small" ? CLEANUP_PROFILES.small : CLEANUP_PROFILES.full;
}

type ReservationTotals = { expired: number; cleaned: number; failed: number };
type PurgeTotals = { claimed: number; purged: number; failed: number };

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    request.headers.get("authorization") !== `Bearer ${secret}`
  ) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const {
    maxBatches: MAX_BATCHES,
    reservation: RESERVATION_BATCH,
    recording: RECORDING_BATCH,
    walkthrough: WALKTHROUGH_BATCH,
    floorAsset: FLOOR_ASSET_BATCH,
  } = cleanupProfile();

  try {
    const admin = createSupabaseAdminClient();
    const backlogBefore = await readBacklog(admin);
    const reservations: ReservationTotals = { expired: 0, cleaned: 0, failed: 0 };
    const recordings: PurgeTotals = { claimed: 0, purged: 0, failed: 0 };
    const walkthroughs: PurgeTotals = { claimed: 0, purged: 0, failed: 0 };
    const floorUploads: PurgeTotals = { claimed: 0, purged: 0, failed: 0 };
    const pdfPreviews: PurgeTotals = { claimed: 0, purged: 0, failed: 0 };
    let batches = 0;

    // Drain more than one page per invocation while keeping runtime bounded.
    // Capabilities expire first; recording and walkthrough claims therefore
    // cannot race a still-live finalization lease.
    for (; batches < MAX_BATCHES; batches += 1) {
      const reservationBatch = await cleanupExpiredAudioUploadReservations(
        admin,
        RESERVATION_BATCH,
      );
      addReservationTotals(reservations, reservationBatch);
      const recordingBatch = await purgeDeletedAudioRecordings(
        admin,
        RECORDING_BATCH,
      );
      addPurgeTotals(recordings, recordingBatch);
      const walkthroughBatch = await purgeDeletedWalkthroughs(
        admin,
        WALKTHROUGH_BATCH,
      );
      addPurgeTotals(walkthroughs, walkthroughBatch);
      const floorUploadBatch = await purgeExistingFloorUploadObjects(
        admin,
        FLOOR_ASSET_BATCH,
      );
      addPurgeTotals(floorUploads, floorUploadBatch);
      const pdfPreviewBatch = await purgePdfPreviewObjects(
        admin,
        FLOOR_ASSET_BATCH,
      );
      addPurgeTotals(pdfPreviews, pdfPreviewBatch);

      if (
        reservationBatch.expired < RESERVATION_BATCH &&
        recordingBatch.claimed < RECORDING_BATCH &&
        walkthroughBatch.claimed < WALKTHROUGH_BATCH &&
        floorUploadBatch.claimed < FLOOR_ASSET_BATCH &&
        pdfPreviewBatch.claimed < FLOOR_ASSET_BATCH
      ) {
        batches += 1;
        break;
      }
    }

    // Recordings a crashed tab left open over three hours (KAL-820).
    const staleRecordings = await endStaleRecordings(admin).catch(() => ({
      found: 0,
      ended: 0,
      failed: 1,
    }));
    // Files of photos/videos/audio deleted over a day ago (kept for undo).
    const deletedMedia = await purgeDeletedMediaFiles(admin, 200).catch(() => ({
      claimed: 0,
      purged: 0,
      failed: 1,
    }));
    // Photo and video rows whose file never arrived (page closed mid-upload).
    const orphanMedia = await softDeleteOrphanMediaRows(admin).catch(() => ({
      checked: 0,
      hidden: 0,
      failed: 1,
    }));
    const backlogAfter = await readBacklog(admin);
    // Cloudflare R2 copies of deleted files (KAL-547). Runs whenever R2 is
    // configured, even with R2_READS off, so turning reads off still cleans up.
    // Its failures are reported but do not fail the Supabase cleanup above.
    const r2 = await sweepR2Copies(admin, r2ConfigFromEnv()).catch(() => null);
    const ok = reservations.failed === 0 &&
      recordings.failed === 0 &&
      walkthroughs.failed === 0 &&
      floorUploads.failed === 0 &&
      pdfPreviews.failed === 0 &&
      deletedMedia.failed === 0 &&
      orphanMedia.failed === 0 &&
      staleRecordings.failed === 0;
    return Response.json(
      {
        ok,
        batches,
        reservations,
        recordings,
        walkthroughs,
        floorUploads,
        pdfPreviews,
        deletedMedia,
        orphanMedia,
        staleRecordings,
        r2,
        backlog: { before: backlogBefore, after: backlogAfter },
      },
      { status: ok ? 200 : 503 },
    );
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}

function addReservationTotals(
  target: ReservationTotals,
  value: ReservationTotals,
) {
  target.expired += value.expired;
  target.cleaned += value.cleaned;
  target.failed += value.failed;
}

function addPurgeTotals(target: PurgeTotals, value: PurgeTotals) {
  target.claimed += value.claimed;
  target.purged += value.purged;
  target.failed += value.failed;
}

async function readBacklog(
  admin: ReturnType<typeof createSupabaseAdminClient>,
) {
  const { data, error } = await admin.rpc("audio_cleanup_backlog");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row && typeof row === "object" ? row : null;
}
