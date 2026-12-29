import { describe, expect, it, vi } from "vitest";
import type { CreateAnnotationInput } from "@/app/actions/annotation-actions";
import { createMarkSaveBatch } from "./mark-save-batch";

const mark = (n: number, size = 1): CreateAnnotationInput => ({
  annotationId: `mark-${n}`,
  mutationId: `save-${n}`,
  walkthroughId: "walk",
  floorId: null,
  pageIndex: 0,
  kind: "pen",
  stroke: { points: [], color: "#000000", opacity: 1, widthPx: 2, note: "x".repeat(size) },
});
const saved = (input: CreateAnnotationInput) => ({
  ok: true as const,
  annotation: {
    id: input.annotationId!, walkthroughId: "walk", floorId: null, pageIndex: 0, kind: "pen" as const,
    stroke: input.stroke, revision: 1, updatedAt: "2026-12-29T00:00:00.000Z",
  },
});
type Many = { mutationId: string; operations: Array<{ annotationId: string; stroke: never }> };
const savedMany = (input: Many) => ({
  ok: true as const,
  mutationId: input.mutationId,
  annotations: input.operations.map(({ annotationId, stroke }) => ({
    id: annotationId, revision: 1, updatedAt: "2026-12-29T00:00:00.000Z", deletedAt: null, stroke,
  })),
});
function bench() {
  const saveOne = vi.fn(async (input: CreateAnnotationInput) => saved(input));
  const saveMany = vi.fn(async (input: unknown) => savedMany(input as Many));
  return { saveOne, saveMany, batch: createMarkSaveBatch({ saveOne, saveMany: saveMany as never }) };
}
async function sendAll(batch: ReturnType<typeof createMarkSaveBatch>, marks: CreateAnnotationInput[]) {
  marks.forEach(batch.add);
  const answers = [];
  for (const input of marks) answers.push(await batch.send(input).catch((error: Error) => error));
  return answers;
}

describe("marks made in one go", () => {
  it("save 50 at a time, and each gets its own answer", async () => {
    const { saveOne, saveMany, batch } = bench();
    const marks = Array.from({ length: 101 }, (_, n) => mark(n));
    const answers = await sendAll(batch, marks);
    expect(saveMany.mock.calls.map(([input]) => (input as Many).operations.length)).toEqual([50, 50]);
    expect(saveOne).toHaveBeenCalledTimes(1);
    expect(answers.map((answer) => "ok" in answer && answer.ok && answer.annotation.id)).toEqual(marks.map((input) => input.annotationId));
  });

  it("keep a save under the size the server takes", async () => {
    const { saveOne, saveMany, batch } = bench();
    await sendAll(batch, [mark(1, 400_000), mark(2, 400_000)]);
    expect(saveMany).not.toHaveBeenCalled();
    expect(saveOne).toHaveBeenCalledTimes(2);
  });

  it("one refused mark does not take the others with it", async () => {
    const { saveOne, saveMany, batch } = bench();
    saveMany.mockResolvedValue({ ok: false, reason: "Invalid annotation mutation." } as never);
    saveOne.mockImplementation(async (input) =>
      input.annotationId === "mark-2" ? ({ ok: false, reason: "Invalid annotation mutation." } as never) : saved(input));
    const answers = await sendAll(batch, [mark(1), mark(2), mark(3)]);
    expect(answers.map((answer) => "ok" in answer && answer.ok)).toEqual([true, false, true]);
    expect(saveMany).toHaveBeenCalledTimes(1);
  });

  it("no answer reaches every mark, and Retry sends them together again", async () => {
    const { saveOne, saveMany, batch } = bench();
    saveMany.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const marks = [mark(1), mark(2), mark(3)];
    expect(await sendAll(batch, marks)).toEqual(marks.map(() => expect.any(TypeError)));
    expect((await sendAll(batch, marks)).map((answer) => "ok" in answer && answer.ok)).toEqual([true, true, true]);
    expect(saveMany).toHaveBeenCalledTimes(2);
    expect(saveOne).not.toHaveBeenCalled();
    expect(new Set(saveMany.mock.calls.map(([input]) => (input as Many).mutationId)).size).toBe(2);
  });
});
