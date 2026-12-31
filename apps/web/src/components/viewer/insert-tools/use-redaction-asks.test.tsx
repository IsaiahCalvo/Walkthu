// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { redactionCards, redactionRequests, type RedactionCardRequest } from "./insert-requests";
import { boxesToCut, useRedactionAsks } from "./use-redaction-asks";

const quad = [{ xPct: 0.2, yPct: 0.2 }, { xPct: 0.3, yPct: 0.2 }, { xPct: 0.3, yPct: 0.3 }, { xPct: 0.2, yPct: 0.3 }];
const box = (id: string, kind = "redact") =>
  ({ id, stroke: { points: [], textMarkup: { kind, text: "", quads: [quad] } } }) as unknown as AnnotationRecord;
const asked = [{ id: "new", pageKey: "plan:0", rects: [] }];

let stop = () => {};
afterEach(() => stop());

it("cuts every box shown on the plan, as Survey does, and none on another plan", () => {
  const ids = boxesToCut(asked, {
    "plan:0": [box("optimistic-new"), box("words", "highlight")],
    "plan:3": [box("older")],
    "other:0": [box("elsewhere")],
  }).map(({ id }) => id);
  expect(ids).toEqual(["new", "older"]);
});

it("reads the pages not seen yet, then asks, and Cancel takes off the box drawn for it", async () => {
  const remove = vi.fn();
  const loadAll = vi.fn(async () => {});
  const heard: RedactionCardRequest[] = [];
  stop = redactionCards.listen("walk", (request) => heard.push(request));
  const start = { shownByPage: { "plan:0": [box("optimistic-new")] } as Record<string, AnnotationRecord[]> };
  const { rerender } = renderHook(
    ({ shownByPage }) => useRedactionAsks({ walkthroughId: "walk", isActive: true, shownByPage, loadAll, remove }),
    { initialProps: start },
  );
  await act(async () => redactionRequests.send({ walkthroughId: "walk", marks: asked, newBoxId: "new" }));
  expect(loadAll).toHaveBeenCalledTimes(1);
  expect(heard).toHaveLength(1);
  // The box has been saved since: Cancel finds it by its own id.
  const saved = box("new");
  rerender({ shownByPage: { "plan:0": [saved, box("older")] } });
  heard[0]!.onCancel();
  expect(remove).toHaveBeenCalledExactlyOnceWith(saved);
});

it("Cancel leaves the page alone when the words were only picked", async () => {
  const remove = vi.fn();
  const heard: RedactionCardRequest[] = [];
  stop = redactionCards.listen("walk", (request) => heard.push(request));
  renderHook(() => useRedactionAsks({
    walkthroughId: "walk", isActive: true, shownByPage: { "plan:0": [box("older")] }, loadAll: () => Promise.reject(new Error("offline")), remove,
  }));
  await act(async () => redactionRequests.send({ walkthroughId: "walk", marks: asked }));
  expect(heard[0]!.marks.map(({ id }) => id)).toEqual(["new", "older"]);
  heard[0]!.onCancel();
  expect(remove).not.toHaveBeenCalled();
});
