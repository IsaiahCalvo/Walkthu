import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "@/lib/auth";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import { loadAnnotationLayersAction, saveAnnotationLayersAction } from "./annotation-layer-actions";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: vi.fn() }));

const walkthroughId = "00000000-0000-4000-8000-000000000001";
const rpc = vi.fn();
let row: { data: unknown; error: unknown };
const two = {
  layers: [
    { id: "default", name: "Default layer", visible: true },
    { id: "layer-1", name: "Layer 1", visible: false },
  ],
  pdfOpacity: 0.5,
};

beforeEach(() => {
  vi.clearAllMocks();
  row = { data: { annotation_layers: two, annotation_layers_revision: 3 }, error: null };
  vi.mocked(getCurrentUser).mockResolvedValue({ id: "u" } as never);
  vi.mocked(authorizeWalkthroughAction).mockResolvedValue({ walkthroughId } as never);
  const builder: Record<string, unknown> = {};
  for (const name of ["select", "eq"]) builder[name] = () => builder;
  builder.maybeSingle = async () => row;
  vi.mocked(createClient).mockResolvedValue({ from: () => builder, rpc } as never);
});

describe("annotation layer actions", () => {
  it("loads the saved list", async () => {
    expect(await loadAnnotationLayersAction({ walkthroughId })).toEqual({ ok: true, layers: two, revision: 3 });
  });

  it("keeps the default layer when the columns are missing", async () => {
    row = { data: null, error: { message: "column does not exist" } };
    expect((await loadAnnotationLayersAction({ walkthroughId })).ok).toBe(false);
  });

  it("answers a guest without sending them to sign in", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null as never);
    expect((await loadAnnotationLayersAction({ walkthroughId })).ok).toBe(false);
    expect((await saveAnnotationLayersAction({ walkthroughId, expectedRevision: 0, layers: two })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("saves through the database and reports conflicts", async () => {
    rpc.mockResolvedValueOnce({ data: { status: "saved", revision: 4, layers: two }, error: null });
    expect(await saveAnnotationLayersAction({ walkthroughId, expectedRevision: 3, layers: two })).toEqual({
      ok: true,
      layers: two,
      revision: 4,
    });
    expect(rpc).toHaveBeenCalledWith("save_walkthrough_annotation_layers", {
      p_walkthrough_id: walkthroughId,
      p_expected_revision: 3,
      p_layers: two,
    });
    rpc.mockResolvedValueOnce({ data: { status: "conflict", revision: 5, layers: two }, error: null });
    expect(await saveAnnotationLayersAction({ walkthroughId, expectedRevision: 3, layers: two })).toMatchObject({
      ok: false,
      conflict: true,
      revision: 5,
    });
  });

  it("refuses writers without access", async () => {
    vi.mocked(authorizeWalkthroughAction).mockResolvedValue(null as never);
    expect((await saveAnnotationLayersAction({ walkthroughId, expectedRevision: 0, layers: two })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});
