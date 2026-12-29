import type { MediaRecord } from "@/lib/walkthroughs";
import type { PendingMediaUpload } from "./pin-state";

const NO_UPLOADS: ReadonlyArray<PendingMediaUpload> = [];

export function pruneUploadedPendingUploads(
  pendingMediaUploads: ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>>,
  pinId: string,
): ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>> {
  const next = new Map(pendingMediaUploads);
  const pending = next.get(pinId);
  if (!pending) return next;

  const stillPending = pending.filter((upload) => upload.status !== "uploaded");
  if (stillPending.length === 0) next.delete(pinId);
  else next.set(pinId, stillPending);

  return next;
}

/** A Node's audio has its own list; the rest shows among its photos. */
export function splitPendingUploads(uploads: ReadonlyArray<PendingMediaUpload>): {
  audio: ReadonlyArray<PendingMediaUpload>;
  media: ReadonlyArray<PendingMediaUpload>;
} {
  if (!uploads.some((upload) => upload.kind === "audio")) return { audio: NO_UPLOADS, media: uploads };
  return {
    audio: uploads.filter((upload) => upload.kind === "audio"),
    media: uploads.filter((upload) => upload.kind !== "audio"),
  };
}

export function appendPendingMediaUpload(
  pendingMediaUploads: ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>>,
  pinId: string,
  upload: PendingMediaUpload,
): ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>> {
  const next = new Map(pendingMediaUploads);
  const existing = next.get(pinId) ?? [];
  next.set(pinId, [...existing, upload]);
  return next;
}

export function failPendingMediaUpload(
  pendingMediaUploads: ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>>,
  pinId: string,
  localId: string,
  error: string,
): ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>> {
  const next = new Map(pendingMediaUploads);
  const existing = next.get(pinId) ?? [];
  next.set(
    pinId,
    existing.map((upload) =>
      upload.localId === localId
        ? { ...upload, status: "error" as const, error }
        : upload,
    ),
  );
  return next;
}

export function dismissPendingMediaUpload(
  pendingMediaUploads: ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>>,
  pinId: string,
  localId: string,
): ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>> {
  const next = new Map(pendingMediaUploads);
  const existing = next.get(pinId) ?? [];
  const updated = existing.filter((upload) => upload.localId !== localId);
  if (updated.length === 0) next.delete(pinId);
  else next.set(pinId, updated);
  return next;
}

export function retryPendingMediaUpload(
  pendingMediaUploads: ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>>,
  pinId: string,
  localId: string,
): ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>> {
  const next = new Map(pendingMediaUploads);
  const existing = next.get(pinId) ?? [];
  next.set(
    pinId,
    existing.map((upload) =>
      upload.localId === localId
        ? { ...upload, status: "uploading" as const, error: undefined }
        : upload,
    ),
  );
  return next;
}

export function waitPendingMediaUpload(
  pendingMediaUploads: ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>>,
  pinId: string,
  localId: string,
): ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>> {
  const next = new Map(pendingMediaUploads);
  const existing = next.get(pinId) ?? [];
  next.set(
    pinId,
    existing.map((upload) =>
      upload.localId === localId
        ? { ...upload, status: "waiting" as const, error: undefined }
        : upload,
    ),
  );
  return next;
}

export function deleteConfirmedMedia(
  confirmedMedia: ReadonlyMap<string, ReadonlyArray<MediaRecord>>,
  pinId: string,
  mediaId: string,
): ReadonlyMap<string, ReadonlyArray<MediaRecord>> {
  const next = new Map(confirmedMedia);
  const records = next.get(pinId);
  if (!records) return next;

  const filtered = records.filter((media) => media.id !== mediaId);
  if (filtered.length === 0) next.delete(pinId);
  else next.set(pinId, filtered);

  return next;
}

export function confirmPendingMediaUpload({
  pendingMediaUploads,
  confirmedMedia,
  pinId,
  localId,
  record,
}: {
  pendingMediaUploads: ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>>;
  confirmedMedia: ReadonlyMap<string, ReadonlyArray<MediaRecord>>;
  pinId: string;
  localId: string;
  record: MediaRecord;
}): {
  pendingMediaUploads: ReadonlyMap<string, ReadonlyArray<PendingMediaUpload>>;
  confirmedMedia: ReadonlyMap<string, ReadonlyArray<MediaRecord>>;
} {
  const pendingNext = new Map(pendingMediaUploads);
  const pending = pendingNext.get(pinId) ?? [];
  const remaining = pending
    .map((upload) =>
      upload.localId === localId && upload.file
        ? { ...upload, status: "uploaded" as const, mediaId: record.id }
        : upload,
    )
    .filter((upload) => upload.localId !== localId || upload.file);
  if (remaining.length === 0) pendingNext.delete(pinId);
  else pendingNext.set(pinId, remaining);

  const confirmedNext = new Map(confirmedMedia);
  const confirmed = confirmedNext.get(pinId) ?? [];
  const alreadyPresent = confirmed.some((media) => media.id === record.id);
  confirmedNext.set(pinId, alreadyPresent ? confirmed : [...confirmed, record]);

  return {
    pendingMediaUploads: pendingNext,
    confirmedMedia: confirmedNext,
  };
}
