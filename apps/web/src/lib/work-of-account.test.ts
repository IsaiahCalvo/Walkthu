// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { keepPendingMedia, listPendingMedia, walksWithPendingMedia } from "./pending-media";
import { keepPendingRecording, listPendingRecordings } from "./pending-recordings";
import { saveChunkTake, withTakes } from "./recording-chunk-store";
import { waitingWalks } from "./waiting-walks";
import { workOfAccount } from "./work-of-account";

const WORK: Record<string, string> = {
  "walkthru:pending-marks:w1#t1": '{"order":1,"row":{}}',
  "walkthru:pending-mark-changes:w1#m1": "{}",
  "walkthru:pending-nodes:w1#t2": "{}",
  "walkthru:pending-node-changes:w1#c1": "{}",
  "walkthru:form-values-waiting:w1#f": "{}",
  "walkthru:layers:w1": '{"layers":[],"pending":true}',
  "walkthru:pending-walk-renames": "[1]",
  "walkthru:pending-template-edits": "[2]",
  "walkthrough:w1:notes": "typed",
  "walkthrough:w1:notes:baseVersion": "3",
  "walkthrough:w1:node:n1:title": "Camera",
};
const LEFT: Record<string, string> = {
  "walkthru:layers:w2": '{"layers":[],"pending":false}',
  "walkthru:comment-outbox:w1": '[{"ownerId":"ann"}]',
  "kalvoe.appearance": "dark",
};
const has = (rows: Record<string, string>) => Object.entries(rows).filter(([key, value]) => localStorage.getItem(key) === value).length;

beforeEach(() => {
  localStorage.clear();
});

describe("workOfAccount", () => {
  it("puts one person's waiting work aside for another, and back when they return", async () => {
    expect(workOfAccount("ann")).toBeNull();
    for (const [key, value] of Object.entries({ ...WORK, ...LEFT })) localStorage.setItem(key, value);
    await keepPendingMedia({ localId: "p1", walkthroughId: "w1", nodeId: null, kind: "photo", file: new File(["x"], "a.jpg") });
    await keepPendingRecording({ recordingId: "r1", walkthroughId: "w1", blob: new Blob(["abc"]), mimeType: "audio/webm" } as Parameters<typeof keepPendingRecording>[0]);
    await saveChunkTake({ recordingId: "r2", walkthroughId: "w1", startedAt: null, mimeType: "audio/webm", pauseSpans: [], levelProfile: null, updatedAt: 1 });
    // The same person, again and again: nothing to wait for, nothing moves.
    expect(workOfAccount("ann")).toBeNull();

    await workOfAccount("bob");
    expect(has(WORK)).toBe(0);
    expect(has(LEFT)).toBe(3);
    expect(await listPendingMedia("w1")).toEqual([]);
    expect(await walksWithPendingMedia()).toEqual([]);
    expect(await listPendingRecordings("w1")).toEqual([]);
    expect(await withTakes("readonly", (takes) => takes.index("walkthroughId").count("w1"))).toBe(0);
    localStorage.removeItem("walkthru:comment-outbox:w1");
    expect(await waitingWalks()).toEqual([]);

    localStorage.setItem("walkthru:pending-marks:w9#b", "bob's");
    await workOfAccount("ann");
    expect(has(WORK)).toBe(Object.keys(WORK).length);
    expect((await listPendingMedia("w1")).map(({ localId }) => localId)).toEqual(["p1"]);
    expect(await listPendingRecordings("w1")).toHaveLength(1);
    expect(await withTakes("readonly", (takes) => takes.index("walkthroughId").count("w1"))).toBe(1);
    expect(localStorage.getItem("walkthru:pending-marks:w9#b")).toBeNull();
    expect(workOfAccount("ann")).toBeNull();

    await workOfAccount("bob");
    expect(localStorage.getItem("walkthru:pending-marks:w9#b")).toBe("bob's");
  });

  it("leaves no trace of someone with nothing waiting", async () => {
    workOfAccount("ann");
    await workOfAccount("bob");
    expect(Object.keys(localStorage)).toEqual(["walkthru:waiting-work-of"]);
  });

  it("finishes what was cut short before the owner's name changed", async () => {
    localStorage.setItem("walkthru:waiting-work-of", "ann");
    localStorage.setItem("walkthru:pending-for:ann:", "1");
    localStorage.setItem("walkthru:pending-for:ann:walkthru:pending-marks:w1#t1", "mark");
    await workOfAccount("ann");
    expect(localStorage.getItem("walkthru:pending-marks:w1#t1")).toBe("mark");
  });
});
