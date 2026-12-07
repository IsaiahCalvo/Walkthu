import { describe, expect, it, vi, beforeEach } from "vitest";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { isWebFeatureOn } from "@/lib/release-channel";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@/utils/supabase/server";
import SurveyProjectWalkPage from "./page";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  }),
}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: vi.fn(() => true),
  webReleaseChannel: vi.fn(() => "nightly"),
}));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/components/viewer/public-share-viewer", () => ({
  PublicShareViewer: vi.fn(() => null),
}));

const PROJECT = "11111111-1111-4111-8111-111111111111";
const WALK = "22222222-2222-4222-8222-222222222222";

const bundle = {
  link_created_at: "2026-11-17T00:00:00Z",
  link_expires_at: null,
  walkthrough: {
    id: WALK,
    name: "Collier walk",
    address: null,
    status: "review",
    updated_at: "2026-11-17T00:00:00Z",
    owner_id: "owner-1",
  },
  floors: [],
  nodes: [],
  media_assets: [
    {
      id: "media-1",
      kind: "photo",
      node_id: null,
      captured_at_ms: 0,
      storage_path: "owner-1/walkthroughs/walk/global-media/media-1.jpg",
    },
  ],
  notes: [],
  audio_recordings: [],
  transcripts: [],
  action_items: [],
};

function signingAdmin() {
  const createSignedUrls = vi.fn(async (paths: string[]) => ({
    data: paths.map((path) => ({ path, signedUrl: `https://files.test/${path}?token=t`, error: null })),
    error: null,
  }));
  const createSignedUrl = vi.fn(async (path: string) => ({
    data: { signedUrl: `https://files.test/${path}?token=t` },
    error: null,
  }));
  const admin = { storage: { from: vi.fn(() => ({ createSignedUrls, createSignedUrl })) } };
  vi.mocked(createSupabaseAdminClient).mockReturnValue(admin as never);
  return admin;
}

describe("Survey Project walk page (KAL-595)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isWebFeatureOn).mockReturnValue(true);
    vi.mocked(getCurrentUser).mockResolvedValue({ id: "member-1" } as never);
  });

  it("reads the walk as the signed-in person, gated by the Project, and shows it read only", async () => {
    const rpc = vi.fn(async () => ({ data: [bundle], error: null }));
    vi.mocked(createClient).mockResolvedValue({ rpc } as never);
    const admin = signingAdmin();

    const element = await SurveyProjectWalkPage({
      params: Promise.resolve({ projectId: PROJECT, walkthroughId: WALK }),
    });

    expect(rpc).toHaveBeenCalledWith("get_project_walkthrough", {
      p_project_id: PROJECT,
      p_walkthrough_id: WALK,
    });
    expect(admin.storage.from).toHaveBeenCalledWith("walkthrough-assets");
    expect(element.props).toMatchObject({
      mode: "readonly",
      shareCreatedAt: "2026-11-17T00:00:00Z",
      shareExpiresAt: null,
      initialData: { id: WALK, name: "Collier walk" },
    });
    const media = (element.props as { initialData: { mediaAssets: Array<{ signedUrl: string | null }> } })
      .initialData.mediaAssets;
    expect(media).toHaveLength(1);
    expect(media[0]?.signedUrl).toContain("media-1.jpg");
  });

  it("404s when the person is not in the Project (the database returns nothing)", async () => {
    vi.mocked(createClient).mockResolvedValue({
      rpc: vi.fn(async () => ({ data: [], error: null })),
    } as never);
    signingAdmin();
    await expect(
      SurveyProjectWalkPage({ params: Promise.resolve({ projectId: PROJECT, walkthroughId: WALK }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(createSupabaseAdminClient).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to sign in and back", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    await expect(
      SurveyProjectWalkPage({ params: Promise.resolve({ projectId: PROJECT, walkthroughId: WALK }) }),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith(
      `/auth?next=${encodeURIComponent(`/survey-projects/${PROJECT}/walks/${WALK}`)}`,
    );
  });

  it("works on stable and rejects malformed IDs before querying", async () => {
    vi.mocked(isWebFeatureOn).mockReturnValue(false);
    await expect(
      SurveyProjectWalkPage({ params: Promise.resolve({ projectId: "nope", walkthroughId: WALK }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(createClient).not.toHaveBeenCalled();

    const rpc = vi.fn(async () => ({ data: [bundle], error: null }));
    vi.mocked(createClient).mockResolvedValue({ rpc } as never);
    signingAdmin();
    await expect(
      SurveyProjectWalkPage({ params: Promise.resolve({ projectId: PROJECT, walkthroughId: WALK }) }),
    ).resolves.toMatchObject({ props: { mode: "readonly" } });
  });
});
