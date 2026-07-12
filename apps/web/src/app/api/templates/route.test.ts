import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { PRIVATE_TEMPLATES_API_CACHE } from "@/lib/http-cache";
import { getTemplates } from "@/lib/walkthroughs";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/lib/walkthroughs", async () => {
  const actual = await vi.importActual<typeof import("@/lib/walkthroughs")>(
    "@/lib/walkthroughs",
  );
  return {
    ...actual,
    getTemplates: vi.fn(async () => []),
  };
});

const requireUserMock = vi.mocked(requireUser);
const getTemplatesMock = vi.mocked(getTemplates);

describe("templates API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires auth and returns templates lazily", async () => {
    getTemplatesMock.mockResolvedValueOnce([
      {
        id: "template-1",
        name: "Inspection",
        description: null,
        nodeTypes: [],
      },
    ]);

    const response = await GET();

    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(getTemplatesMock).toHaveBeenCalledTimes(1);
    expect(response.headers.get("cache-control")).toBe(
      PRIVATE_TEMPLATES_API_CACHE,
    );
    expect(response.headers.get("server-timing")).toContain("templates;dur=");
    await expect(response.json()).resolves.toEqual({
      templates: [
        {
          id: "template-1",
          name: "Inspection",
          description: null,
          nodeTypes: [],
        },
      ],
    });
  });
});
