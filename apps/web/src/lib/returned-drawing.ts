import { mutateSavedAnnotationsAction } from "@/app/actions/annotation-actions";
import { createClient } from "@/utils/supabase/client";
import { ANNOTATION_MUTATION_LIMITS } from "./annotation-mutation";
import { fetchConfirmedFloorAnnotationSnapshot } from "./pdf-export/annotation-snapshot";
import { PDF_EXPORT_LIMITS } from "./pdf-export/limits";
import type { OwnMark, ReturnedMarks } from "./pdf-export/returned-marks";
import { createPdfExportSnapshotTransport } from "./pdf-export/snapshot-stream";

const LONGEST_READ_MS = 60_000;

function readInWorker(source: Uint8Array, floorId: string, own: OwnMark[]): Promise<ReturnedMarks | null> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./pdf-export/returned-marks.worker.ts", import.meta.url), {
      type: "module",
      name: "walkthru-returned-marks",
    });
    const timer = setTimeout(() => end(() => reject(new Error("Reading the marks took too long."))), LONGEST_READ_MS);
    const end = (then: () => void) => {
      clearTimeout(timer);
      worker.terminate();
      then();
    };
    worker.onmessage = ({ data }: MessageEvent<{ result: ReturnedMarks | null }>) => end(() => resolve(data.result));
    worker.onerror = () => end(() => reject(new Error("The marks could not be read.")));
    worker.postMessage({ source, floorId, own });
  });
}

/**
 * A new version that is this walk's own export come back (returned-marks.ts):
 * the file to send, and what to do to the walk's marks once it is in place.
 * Null when the file is news, or can't be read: then it goes up as it is.
 */
export async function readReturnedDrawing(
  file: File,
  { walkthroughId, floorId }: { walkthroughId: string; floorId: string },
): Promise<{ file: File; changeMarks: () => Promise<void> } | null> {
  if (file.size > PDF_EXPORT_LIMITS.maxSourceBytes) return null;
  try {
    const signal = AbortSignal.timeout(LONGEST_READ_MS);
    const transport = await createPdfExportSnapshotTransport({ client: createClient(), signal });
    const own = (await fetchConfirmedFloorAnnotationSnapshot({ transport, walkthroughId, floorId, signal }))
      .map(({ id, revision, stroke }) => ({ id, revision, stroke }));
    const read = await readInWorker(new Uint8Array(await file.arrayBuffer()), floorId, own);
    if (!read || (!read.bytes && !read.updates.length && !read.deletes.length)) return null;
    return {
      file: read.bytes ? new File([read.bytes as BlobPart], file.name, { type: file.type || "application/pdf" }) : file,
      changeMarks: () => changeMarks(walkthroughId, read),
    };
  } catch (error) {
    console.warn("[returned-drawing] marks not read", error);
    return null;
  }
}

async function changeMarks(walkthroughId: string, { updates, deletes }: ReturnedMarks): Promise<void> {
  const operations = [
    ...updates.map(({ id, revision, stroke }) => ({ type: "update" as const, annotationId: id, expectedRevision: revision, stroke })),
    ...deletes.map(({ id, revision }) => ({ type: "delete" as const, annotationId: id, expectedRevision: revision })),
  ];
  // One mark somebody changed just now refuses the whole save, so halve it.
  const save = async (part: typeof operations): Promise<void> => {
    if (!part.length) return;
    const result = await mutateSavedAnnotationsAction({ walkthroughId, mutationId: crypto.randomUUID(), operations: part }).catch(() => null);
    if (result?.ok) return;
    if (part.length === 1) return console.warn("[returned-drawing] a mark kept its old version", part[0]!.annotationId);
    const half = Math.ceil(part.length / 2);
    await save(part.slice(0, half));
    await save(part.slice(half));
  };
  const most = ANNOTATION_MUTATION_LIMITS.maxOperations;
  for (let at = 0; at < operations.length; at += most) await save(operations.slice(at, at + most));
}
