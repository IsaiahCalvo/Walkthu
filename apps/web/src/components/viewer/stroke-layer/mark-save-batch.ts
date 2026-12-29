import type { AnnotationStroke, CreateAnnotationInput, CreateAnnotationResult } from "@/app/actions/annotation-actions";
import type { AnnotationMutationResult } from "@/lib/annotation-mutation";
import { addSaveSize, fitsOneSave, markSaveSize } from "./save-size";

/**
 * Marks made together (a paste, a duplicate) save together, up to 50 at a
 * time. Each mark still asks for its own save, in its own turn: the first one
 * takes the next marks in line along, and their turns then find the answer
 * waiting. One request a mark took minutes for a thousand marks, and Undo
 * waited for all of them.
 */
export type MarkSaveBatch = {
  /** Puts a mark in line. Called when the mark is made, before its turn. */
  add: (input: CreateAnnotationInput) => void;
  /** Saves the mark, or gives the answer an earlier one already brought. */
  send: (input: CreateAnnotationInput) => Promise<CreateAnnotationResult>;
};

export function createMarkSaveBatch(server: {
  saveOne: (input: CreateAnnotationInput) => Promise<CreateAnnotationResult>;
  saveMany: (input: unknown) => Promise<AnnotationMutationResult>;
}): MarkSaveBatch {
  const waiting = new Map<string, CreateAnnotationInput>();
  const sent = new Map<string, Promise<AnnotationMutationResult>>();

  const takeAlong = (first: CreateAnnotationInput) => {
    const together = [first];
    let size = markSaveSize(first.stroke);
    for (const input of waiting.values()) {
      if (input.annotationId === first.annotationId) continue;
      size = addSaveSize(size, markSaveSize(input.stroke));
      if (!fitsOneSave(size)) break;
      together.push(input);
    }
    return together;
  };

  return {
    add: (input) => {
      if (input.annotationId) waiting.set(input.annotationId, input);
    },
    send: async (input) => {
      const id = input.annotationId!;
      if (!sent.has(id)) {
        const together = takeAlong(input);
        for (const mark of together) waiting.delete(mark.annotationId!);
        if (together.length === 1) return server.saveOne(input);
        const answer = server.saveMany({
          walkthroughId: input.walkthroughId,
          mutationId: crypto.randomUUID(),
          operations: together.map((mark) => ({
            type: "create",
            annotationId: mark.annotationId,
            floorId: mark.floorId,
            pageIndex: mark.pageIndex,
            kind: mark.kind,
            stroke: mark.stroke,
          })),
        });
        answer.catch(() => undefined);
        for (const mark of together) sent.set(mark.annotationId!, answer);
      }
      const answer = sent.get(id)!;
      // Asked for once: a retry goes to the server again.
      sent.delete(id);
      const result = await answer;
      if (!result.ok) {
        // One mark the server won't take must not lose the others with it.
        return /timed out/i.test(result.reason) ? result : server.saveOne(input);
      }
      const row = result.annotations.find((annotation) => annotation.id === id);
      if (!row?.stroke) return { ok: false, reason: "Save failed." };
      return {
        ok: true,
        annotation: {
          id,
          walkthroughId: input.walkthroughId,
          floorId: input.floorId,
          pageIndex: input.pageIndex,
          kind: input.kind,
          stroke: row.stroke as AnnotationStroke,
          revision: row.revision,
          updatedAt: row.updatedAt,
        },
      };
    },
  };
}
