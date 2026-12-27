import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { validatePdfPreviewUpload } from "@/lib/pdf-preview-upload";
import { assertWalkthroughStorageAvailable } from "@/lib/storage-quota";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { validateUploadedWalkthroughObject } from "@/lib/uploaded-object-validation";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import {
  finishDrawingRevisionAction,
  listDrawingVersionsAction,
  startDrawingRevisionAction,
} from "./drawing-revision-actions";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/storage-quota", () => ({ assertWalkthroughStorageAvailable: vi.fn() }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: vi.fn() }));
vi.mock("@/lib/uploaded-object-validation", () => ({ validateUploadedWalkthroughObject: vi.fn() }));
vi.mock("@/lib/pdf-preview-upload", () => ({
  MAX_PDF_PREVIEW_BYTES: 300 * 1024,
  MAX_PDF_PREVIEW_EDGE_PX: 1280,
  validatePdfPreviewUpload: vi.fn(),
}));

const userId = "00000000-0000-4000-8000-0000000000aa";
const walkthroughId = "00000000-0000-4000-8000-000000000001";
const floorId = "00000000-0000-4000-8000-000000000002";
const assetId = "00000000-0000-4000-8000-000000000003";
const token = "a".repeat(64);

function userClient(rows: Record<string, unknown>, signedPath?: (path: string) => string) {
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    for (const name of ["select", "eq", "is", "in", "order", "limit"]) builder[name] = () => builder;
    builder.maybeSingle = async () => ({ data: rows[table], error: null });
    builder.then = (resolve: (value: unknown) => unknown) =>
      resolve({ data: rows[`${table}[]`] ?? [], error: null });
    return builder;
  };
  const signed: string[] = [];
  const storage = {
    from: () => ({
      createSignedUploadUrl: async (path: string) => {
        signed.push(path);
        return { data: { signedUrl: `https://up/${path}`, path: signedPath ? signedPath(path) : path }, error: null };
      },
    }),
  };
  return { client: { from, storage }, signed };
}

function adminClient(results: Record<string, { data: unknown; error?: unknown }>) {
  const rpc = vi.fn(async (name: string, _args?: unknown) => results[name] ?? { data: null, error: { message: "missing" } });
  const removed: string[][] = [];
  const client = {
    rpc,
    storage: {
      from: () => ({
        remove: async (paths: string[]) => {
          removed.push(paths);
          return { data: [], error: null };
        },
      }),
    },
  };
  return { client, rpc, removed };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: userId, accountPlan: "pro" } as never);
  vi.mocked(authorizeWalkthroughAction).mockResolvedValue({ walkthroughId } as never);
  vi.mocked(assertWalkthroughStorageAvailable).mockResolvedValue({ ok: true } as never);
  vi.mocked(validateUploadedWalkthroughObject).mockResolvedValue({ ok: true, sizeBytes: 10, mimeType: "application/pdf" } as never);
  vi.mocked(validatePdfPreviewUpload).mockResolvedValue({ ok: true, byteSize: 50, sha256: "b".repeat(64) });
});

const pdfInput = {
  walkthroughId,
  floorId,
  fileName: "Rev B / East.pdf",
  fileSize: 1000,
  fileType: "application/pdf",
  preview: { fileSize: 50, fileType: "image/jpeg", width: 640, height: 480 },
};

describe("startDrawingRevisionAction", () => {
  it("adds the new file rows under the walkthrough's folder and signs both uploads", async () => {
    const user = userClient({ floors: { id: floorId, active_asset_id: "old" }, floor_assets: { version: 2 } });
    const admin = adminClient({ create_drawing_revision_upload: { data: { version: 3, removed: [] } } });
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);

    const result = await startDrawingRevisionAction(pdfInput);

    expect(result.ok).toBe(true);
    const args = admin.rpc.mock.calls[0][1] as unknown as Record<string, string>;
    expect(args.p_storage_path).toMatch(new RegExp(`^${userId}/${walkthroughId}/source/[0-9a-f-]+/v3/drawing\\.pdf$`));
    expect(args.p_preview_storage_path).toMatch(/\/raster\/[0-9a-f-]+\/v3\/first-page\.jpg$/);
    expect(args.p_original_filename).toBe("Rev B / East.pdf");
    expect(user.signed).toEqual([args.p_storage_path, args.p_preview_storage_path]);
  });

  it("refuses HEIC and a PDF without a preview", async () => {
    vi.mocked(createClient).mockResolvedValue(userClient({}).client as never);
    expect(await startDrawingRevisionAction({ ...pdfInput, fileName: "a.heic", fileType: "image/heic", preview: undefined }))
      .toMatchObject({ ok: false });
    expect(await startDrawingRevisionAction({ ...pdfInput, preview: undefined }))
      .toEqual({ ok: false, reason: "A valid PDF first-page preview is required." });
  });

  it("explains when another version is still uploading", async () => {
    vi.mocked(createClient).mockResolvedValue(
      userClient({ floors: { id: floorId, active_asset_id: "old" } }).client as never,
    );
    vi.mocked(createSupabaseAdminClient).mockReturnValue(
      adminClient({ create_drawing_revision_upload: { data: null, error: { code: "55000" } } }).client as never,
    );
    expect(await startDrawingRevisionAction(pdfInput)).toEqual({
      ok: false,
      reason: "Another new version of this drawing is still uploading. Try again in a minute.",
    });
  });

  it("undoes the rows when Storage signs a different path", async () => {
    const user = userClient({ floors: { id: floorId, active_asset_id: "old" } }, (path) => `${path}x`);
    const admin = adminClient({
      create_drawing_revision_upload: { data: { version: 2, removed: [] } },
      cancel_drawing_revision_upload: { data: ["p1", "p2"] },
    });
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);
    expect((await startDrawingRevisionAction(pdfInput)).ok).toBe(false);
    expect(admin.rpc).toHaveBeenCalledWith("cancel_drawing_revision_upload", expect.anything());
    expect(admin.removed).toEqual([["p1", "p2"]]);
  });
});

describe("finishDrawingRevisionAction", () => {
  const rows = {
    floor_assets: { id: assetId, storage_path: "s.pdf", format: "pdf", owner_id: userId },
  };

  it("checks the preview, attests it, then makes the new file current", async () => {
    let call = 0;
    const user = userClient(rows);
    // Second floor_assets read is the preview row.
    const from = user.client.from;
    user.client.from = (table: string) => {
      const builder = from(table);
      if (table === "floor_assets") {
        const preview = call++ > 0;
        builder.maybeSingle = async () => ({
          data: preview ? { id: "p", storage_path: "p.jpg", width: 640, height: 480 } : rows.floor_assets,
          error: null,
        });
      }
      return builder;
    };
    const admin = adminClient({
      get_pdf_first_page_preview_storage_version_token: { data: [{ storage_version_token: token }] },
      attest_pdf_first_page_preview_version: { data: true },
      finalize_drawing_revision: { data: { status: "finalized", version: 3 } },
    });
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);

    expect(await finishDrawingRevisionAction({ walkthroughId, floorId, assetId, pageCount: 4 })).toEqual({
      ok: true,
      version: 3,
    });
    expect(admin.rpc.mock.calls.map((c) => c[0])).toEqual([
      "get_pdf_first_page_preview_storage_version_token",
      "attest_pdf_first_page_preview_version",
      "finalize_drawing_revision",
    ]);
    expect(admin.rpc).toHaveBeenLastCalledWith("finalize_drawing_revision", expect.objectContaining({ p_page_count: 4 }));
  });

  it("refuses a shorter file when marks sit on the missing pages, and removes the upload", async () => {
    const user = userClient({ floor_assets: { ...rows.floor_assets, format: "png" } });
    const admin = adminClient({
      finalize_drawing_revision: { data: { status: "pages_in_use", pages: [1] } },
      cancel_drawing_revision_upload: { data: ["s.png"] },
    });
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);

    const result = await finishDrawingRevisionAction({ walkthroughId, floorId, assetId, pageCount: 1 });
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.reason).toContain("use page 2");
    expect(admin.removed).toEqual([["s.png"]]);
  });

  it("removes the upload when the file fails its check", async () => {
    vi.mocked(validateUploadedWalkthroughObject).mockResolvedValue({ ok: false, reason: "This kind of file can’t be added here." } as never);
    const admin = adminClient({ cancel_drawing_revision_upload: { data: ["s.pdf"] } });
    vi.mocked(createClient).mockResolvedValue(userClient(rows).client as never);
    vi.mocked(createSupabaseAdminClient).mockReturnValue(admin.client as never);
    expect(await finishDrawingRevisionAction({ walkthroughId, floorId, assetId, pageCount: 2 })).toEqual({
      ok: false,
      reason: "This kind of file can’t be added here.",
    });
    expect(admin.rpc).not.toHaveBeenCalledWith("finalize_drawing_revision", expect.anything());
  });
});

describe("listDrawingVersionsAction", () => {
  it("lists the current file and older ones", async () => {
    const user = userClient({
      floors: { active_asset_id: "b" },
      "floor_assets[]": [
        { id: "a", version: 1, format: "pdf", original_filename: "Set.pdf", created_at: "2026-11-01" },
        { id: "b", version: 2, format: "pdf", original_filename: "Rev B.pdf", created_at: "2026-11-15" },
      ],
    });
    vi.mocked(createClient).mockResolvedValue(user.client as never);
    const result = await listDrawingVersionsAction({ walkthroughId, floorId });
    expect(result.ok && result.versions.map((v) => [v.fileName, v.current])).toEqual([
      ["Rev B.pdf", true],
      ["Set.pdf", false],
    ]);
  });
});
