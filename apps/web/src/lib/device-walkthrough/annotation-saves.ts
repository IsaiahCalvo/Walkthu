"use client";

// The viewer's save calls (KAL-666). A walkthrough in an account saves
// through its server action, as before. A no-account file kept on this
// device saves to the browser's storage and never calls the server: a
// server action would send a signed-out visitor to the sign-in page.
// One file per kind of save, so each pulls in only its own server action.

import {
  createAnnotationAction as createAnnotationOnServer,
  mutateSavedAnnotationsAction as mutateSavedAnnotationsOnServer,
  type CreateAnnotationInput,
  type CreateAnnotationResult,
} from "@/app/actions/annotation-actions";
import type { AnnotationMutationResult } from "@/lib/annotation-mutation";
import { keepLeavingMarks } from "./leaving-marks";
import { annotationMutationInFile, applyAnnotationMutation } from "./model";
import { isDeviceWalkthrough } from "./registry";
import { updateDeviceWalkthrough } from "./store";

const NOT_KEPT = "This change could not be kept on this device.";

export const ANNOTATION_SAVE_TIMEOUT_MS = 20_000;
export const ANNOTATION_SAVE_TIMEOUT_REASON = "Save timed out. Try again.";

type ServerActionFailure = { ok: false; reason: string };

/**
 * Nothing came back: the sign-in ended and the page is on its way to the
 * sign-in form (action-client.ts). It reads as an ordinary failed save, but
 * nobody refused the mark, so `throwIfNoAnswer` lets a caller that can keep
 * the mark on this device do so (KAL-977).
 */
const SAVE_GOT_NO_ANSWER: ServerActionFailure = { ok: false, reason: "Save failed." };

export async function throwIfNoAnswer<T>(save: Promise<T>): Promise<T> {
  const result = await save;
  if ((result as unknown) === SAVE_GOT_NO_ANSWER) throw new TypeError("The server gave no answer.");
  return result;
}

function isActionOutcome(value: unknown): value is { ok: boolean } {
  return Boolean(
    value &&
      typeof value === "object" &&
      typeof (value as { ok?: unknown }).ok === "boolean",
  );
}

async function withAnnotationSaveTimeout<T extends { ok: boolean }>(
  call: Promise<T>,
  timeoutMs: number = ANNOTATION_SAVE_TIMEOUT_MS,
): Promise<T | ServerActionFailure> {
  const pending = Promise.resolve(call);
  // Avoid unhandled rejections if the underlying server call rejects after timeout.
  pending.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const outcome = await Promise.race([
      pending,
      new Promise<ServerActionFailure>((resolve) => {
        timer = setTimeout(() => {
          resolve({ ok: false, reason: ANNOTATION_SAVE_TIMEOUT_REASON });
        }, timeoutMs);
      }),
    ]);
    if (outcome == null) return SAVE_GOT_NO_ANSWER;
    return isActionOutcome(outcome) ? outcome : { ok: false, reason: "Save failed." };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function walkthroughIdOf(input: unknown): string | null {
  const id = (input as { walkthroughId?: unknown } | null)?.walkthroughId;
  return typeof id === "string" ? id : null;
}

function newId(): string {
  return crypto.randomUUID();
}

/** Kept at once, then put into the file: the page may be closing. */
async function saveOnDevice(walkthroughId: string, mutation: unknown): Promise<AnnotationMutationResult | null> {
  const kept = keepLeavingMarks(walkthroughId, mutation);
  try {
    return await updateDeviceWalkthrough(walkthroughId, (file) =>
      kept.taken()
        ? { file, result: annotationMutationInFile(file, mutation) }
        : applyAnnotationMutation(file, mutation),
    );
  } finally {
    kept.drop();
  }
}

export async function createAnnotationAction(
  input: CreateAnnotationInput,
): Promise<CreateAnnotationResult> {
  if (!isDeviceWalkthrough(input?.walkthroughId)) {
    return withAnnotationSaveTimeout(createAnnotationOnServer(input));
  }
  const annotationId = input.annotationId ?? newId();
  const saved = await saveOnDevice(input.walkthroughId, {
    walkthroughId: input.walkthroughId,
    mutationId: input.mutationId ?? newId(),
    operations: [
      {
        type: "create",
        annotationId,
        floorId: input.floorId,
        pageIndex: input.pageIndex,
        kind: input.kind,
        stroke: input.stroke,
      },
    ],
  });
  if (!saved) return { ok: false, reason: NOT_KEPT };
  if (!saved.ok) return saved;
  const row = saved.annotations[0];
  if (!row?.stroke) return { ok: false, reason: NOT_KEPT };
  return {
    ok: true,
    annotation: {
      id: row.id,
      walkthroughId: input.walkthroughId,
      floorId: input.floorId,
      pageIndex: input.pageIndex,
      kind: input.kind,
      stroke: row.stroke,
      revision: row.revision,
      updatedAt: row.updatedAt,
    },
  };
}

export async function mutateSavedAnnotationsAction(input: unknown): Promise<AnnotationMutationResult> {
  const walkthroughId = walkthroughIdOf(input);
  if (!walkthroughId || !isDeviceWalkthrough(walkthroughId)) {
    return withAnnotationSaveTimeout(mutateSavedAnnotationsOnServer(input));
  }
  const saved = await saveOnDevice(walkthroughId, input);
  return saved ?? { ok: false, reason: NOT_KEPT };
}
