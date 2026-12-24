import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import type { ExportAnnotationsByPage } from "./export-annotation";
import { permanentlyRedact, withOnlyTheseRedactions } from "./redacted-copy";

const rect = { left: 0.1, top: 0.2, right: 0.4, bottom: 0.25 };

it("blacks out only the boxes that were asked for", () => {
  const waiting = { type: "highlight", markupKind: "redact", id: "other" };
  const kept = { type: "highlight", markupKind: "underline", id: "line" };
  const marks = { 1: [waiting, kept], 2: [waiting] } as unknown as ExportAnnotationsByPage;
  const next = withOnlyTheseRedactions(marks, [{ id: "asked", pageIndex: 2, rects: [rect] }]);
  expect(Object.keys(next)).toEqual(["1", "3"]);
  expect(next[1]).toEqual([kept]);
  expect(next[3]).toMatchObject([{ id: "asked", markupKind: "redact", leftPct: 0.1, topPct: 0.2 }]);
});

it("never hands over a copy that misses one of the boxes", async () => {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  await expect(permanentlyRedact(await doc.save(), [{ id: "asked", pageIndex: 0, rects: [rect] }])).rejects.toThrow(/did not reach/);
});
