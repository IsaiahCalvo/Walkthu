import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  purgeExistingFloorUploadObjects,
  purgePdfPreviewObjects,
} from "./floor-asset-object-cleanup";

const mocks = {
  rpc: vi.fn(),
  remove: vi.fn(),
};

const admin = {
  rpc: mocks.rpc,
  storage: { from: () => ({ remove: mocks.remove }) },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.remove.mockResolvedValue({ data: [], error: null });
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "claim_existing_floor_upload_cleanup_batch") {
      return {
        data: [{
          cleanup_id: "floor-1",
          claim_id: "claim-floor-1",
          object_names: ["source.pdf", "preview.jpg"],
        }],
        error: null,
      };
    }
    if (name === "claim_pdf_preview_object_cleanup_batch") {
      return {
        data: [{
          cleanup_id: "old-preview.jpg",
          claim_id: "claim-preview-1",
          object_names: ["old-preview.jpg"],
        }],
        error: null,
      };
    }
    return { data: true, error: null };
  });
});

describe("durable floor asset object cleanup", () => {
  it("purges canceled upload bytes and completes the retained outbox job", async () => {
    await expect(purgeExistingFloorUploadObjects(admin as never, 25)).resolves.toEqual({
      claimed: 1,
      purged: 1,
      failed: 0,
    });
    expect(mocks.remove).toHaveBeenCalledWith(["source.pdf", "preview.jpg"]);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "complete_existing_floor_upload_cleanup",
      { p_cleanup_id: "floor-1", p_claim_id: "claim-floor-1" },
    );
  });

  it("purges a replaced PDF preview object through its durable retry job", async () => {
    await expect(purgePdfPreviewObjects(admin as never, 25)).resolves.toEqual({
      claimed: 1,
      purged: 1,
      failed: 0,
    });
    expect(mocks.remove).toHaveBeenCalledWith(["old-preview.jpg"]);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "complete_pdf_preview_object_cleanup",
      { p_cleanup_id: "old-preview.jpg", p_claim_id: "claim-preview-1" },
    );
  });

  it("leaves a failed exact-path removal pending for the next scheduled retry", async () => {
    mocks.remove.mockResolvedValueOnce({
      data: null,
      error: { message: "storage unavailable" },
    });

    await expect(purgePdfPreviewObjects(admin as never, 25)).resolves.toEqual({
      claimed: 1,
      purged: 0,
      failed: 1,
    });
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "complete_pdf_preview_object_cleanup",
      expect.anything(),
    );
    expect(mocks.rpc).toHaveBeenCalledWith(
      "fail_pdf_preview_object_cleanup",
      {
        p_cleanup_id: "old-preview.jpg",
        p_claim_id: "claim-preview-1",
      },
    );
  });
});
