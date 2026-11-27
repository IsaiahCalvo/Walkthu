import { describe, expect, it, vi } from "vitest";
import {
  purgeExistingFloorUploadObjects,
  purgePdfPreviewObjects,
} from "./floor-asset-object-cleanup";
import { purgeDeletedMediaFiles } from "./deleted-media-file-cleanup";

/**
 * SupabaseClient.rpc reads `this.rest` internally, so detaching `const rpc = admin.rpc`
 * and calling `rpc(...)` bare throws TypeError at runtime. This mock enforces `this === client`.
 */
class StrictThisAdminClient {
  readonly calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  readonly removed: string[][] = [];

  storage = {
    from: (_bucket: string) => ({
      remove: async (paths: string[]) => {
        this.removed.push(paths);
        return { error: null };
      },
    }),
  };

  async rpc(name: string, args: Record<string, unknown>) {
    if (!(this instanceof StrictThisAdminClient)) {
      throw new TypeError("Cannot read properties of undefined (reading 'rest')");
    }
    this.calls.push({ name, args });
    if (name.startsWith("claim_")) {
      return {
        data: [
          {
            cleanup_id: "c-1",
            claim_id: "cl-1",
            object_names: ["org/path/a.pdf"],
          },
        ],
        error: null,
      };
    }
    if (name === "list_purgeable_deleted_media_paths") {
      return {
        data: [{ storage_path: "org/media/old.jpg" }],
        error: null,
      };
    }
    return { data: true, error: null };
  }
}

describe("cleanup admin.rpc binding", () => {
  it("preserves `this` on admin.rpc in purgeExistingFloorUploadObjects and purgePdfPreviewObjects", async () => {
    const admin = new StrictThisAdminClient();
    const floorResult = await purgeExistingFloorUploadObjects(admin as never, 10);
    expect(floorResult).toEqual({ claimed: 1, purged: 1, failed: 0 });
    expect(admin.calls.map((c) => c.name)).toEqual([
      "claim_existing_floor_upload_cleanup_batch",
      "complete_existing_floor_upload_cleanup",
    ]);

    const admin2 = new StrictThisAdminClient();
    const previewResult = await purgePdfPreviewObjects(admin2 as never, 5);
    expect(previewResult).toEqual({ claimed: 1, purged: 1, failed: 0 });
    expect(admin2.calls.map((c) => c.name)).toEqual([
      "claim_pdf_preview_object_cleanup_batch",
      "complete_pdf_preview_object_cleanup",
    ]);
  });

  it("preserves `this` on admin.rpc in purgeDeletedMediaFiles", async () => {
    const admin = new StrictThisAdminClient();
    const result = await purgeDeletedMediaFiles(admin as never, 20);
    expect(result).toEqual({ claimed: 1, purged: 1, failed: 0 });
    expect(admin.calls).toEqual([
      { name: "list_purgeable_deleted_media_paths", args: { p_limit: 20 } },
    ]);
    expect(admin.removed).toEqual([["org/media/old.jpg"]]);
    expect(vi.isMockFunction(admin.rpc)).toBe(false);
  });
});
