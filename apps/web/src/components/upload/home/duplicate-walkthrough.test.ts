import { beforeEach, describe, expect, it, vi } from "vitest";
import { duplicateWalkthroughAction } from "@/app/actions/walkthrough-duplicate-actions";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { duplicateWalkthrough } from "./duplicate-walkthrough";

vi.mock("@/app/actions/walkthrough-duplicate-actions", () => ({ duplicateWalkthroughAction: vi.fn() }));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({ deleteWalkthroughsAction: vi.fn() }));

const next = { walkthroughId: "copy", from: 26, planKey: "k" };
const duplicate = vi.mocked(duplicateWalkthroughAction);

beforeEach(() => {
  duplicate.mockReset();
  vi.mocked(deleteWalkthroughsAction).mockReset().mockResolvedValue({ ok: true, deleted: 1 });
});

describe("duplicateWalkthrough", () => {
  it("asks again until every file is copied", async () => {
    duplicate
      .mockResolvedValueOnce({ ok: false, reason: "Copied 26 of 40 files.", next })
      .mockResolvedValueOnce({ ok: true, walkthroughId: "copy", name: "A (Copy)" });
    await expect(duplicateWalkthrough("w1")).resolves.toMatchObject({ ok: true, walkthroughId: "copy" });
    expect(duplicate).toHaveBeenLastCalledWith({ walkthroughId: "w1", next });
    expect(deleteWalkthroughsAction).not.toHaveBeenCalled();
  });

  it("deletes a copy that stopped partway, whether refused or cut off", async () => {
    duplicate
      .mockResolvedValueOnce({ ok: false, reason: "Copied 26 of 40 files.", next })
      .mockResolvedValueOnce({ ok: false, reason: "No." });
    await expect(duplicateWalkthrough("w1")).resolves.toEqual({ ok: false, reason: "No." });
    duplicate
      .mockResolvedValueOnce({ ok: false, reason: "Copied 26 of 40 files.", next })
      .mockRejectedValueOnce(new Error("offline"));
    await expect(duplicateWalkthrough("w1")).rejects.toThrow("offline");
    expect(vi.mocked(deleteWalkthroughsAction).mock.calls).toEqual([[["copy"]], [["copy"]]]);
  });
});
