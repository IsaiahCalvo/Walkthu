import { beforeEach, describe, expect, it, vi } from "vitest";
import { duplicateWalkthroughAction } from "@/app/actions/walkthrough-duplicate-actions";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { linkProjectWalk } from "@/lib/suite/project-client";
import { duplicateWalkthrough, keepInProjects } from "./duplicate-walkthrough";

vi.mock("@/app/actions/walkthrough-duplicate-actions", () => ({ duplicateWalkthroughAction: vi.fn() }));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({ deleteWalkthroughsAction: vi.fn() }));
vi.mock("@/lib/suite/project-client", () => ({ linkProjectWalk: vi.fn() }));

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

describe("keepInProjects", () => {
  const link = vi.mocked(linkProjectWalk);
  beforeEach(() => link.mockReset().mockResolvedValue(undefined));

  it("puts the copy in each project of the original", async () => {
    await expect(keepInProjects("copy", ["p1", "p2", "p1"])).resolves.toBe(true);
    expect(link.mock.calls).toEqual([["p1", "copy"], ["p2", "copy"]]);
    await expect(keepInProjects("copy", [])).resolves.toBe(true);
  });

  it("skips a project this person can only view, and says when another fails", async () => {
    link.mockRejectedValueOnce(new Error("View only", { cause: 403 }));
    await expect(keepInProjects("copy", ["p1", "p2"])).resolves.toBe(true);
    expect(link).toHaveBeenCalledTimes(2);
    link.mockRejectedValueOnce(new Error("Offline"));
    await expect(keepInProjects("copy", ["p1", "p2"])).resolves.toBe(false);
    expect(link).toHaveBeenLastCalledWith("p2", "copy");
  });
});
