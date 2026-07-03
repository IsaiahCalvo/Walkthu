import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { resetRateLimitStore } from "@/lib/rate-limit";

const getCurrentUserMock = vi.fn();
const createClientMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => getCurrentUserMock(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: () => createClientMock(),
}));

import { GET } from "./route";

function pdfClient() {
  return {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            is: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({
                data: {
                  id: "asset-1",
                  format: "pdf",
                  storage_path: "owner-1/floor.pdf",
                  original_filename: "floor.pdf",
                },
                error: null,
              })),
            })),
          })),
        })),
      })),
    })),
    storage: {
      from: vi.fn(() => ({
        createSignedUrl: vi.fn(async () => ({
          data: { signedUrl: "https://storage.example/signed" },
          error: null,
        })),
      })),
    },
  };
}

function makeRequest(ip = "203.0.113.11") {
  return new Request("https://app.example/api/floor-assets/asset-1/file", {
    headers: { "x-real-ip": ip },
  });
}

const ctx = { params: Promise.resolve({ assetId: "asset-1" }) };

describe("floor-asset file proxy rate limit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    getCurrentUserMock.mockResolvedValue({ id: "user-1" });
    createClientMock.mockResolvedValue(pdfClient());
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response("pdf-bytes", {
          status: 200,
          headers: { "Content-Type": "application/pdf" },
        }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns 401 before any rate limit is consumed for an unauthenticated request", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    const response = await GET(makeRequest(), ctx);
    expect(response.status).toBe(401);
    // No storage/signing happened because auth short-circuited first.
    expect(fetch).not.toHaveBeenCalled();
  });

  it("streams the PDF under the cap", async () => {
    const response = await GET(makeRequest(), ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
  });

  it("returns 429 after the asset-proxy per-user cap", async () => {
    let last: Response | null = null;
    // asset-proxy cap is 60/min per user; the 61st trips it.
    for (let i = 0; i < 61; i += 1) {
      last = await GET(makeRequest(), ctx);
    }

    expect(last?.status).toBe(429);
    const retryAfter = last?.headers.get("Retry-After");
    expect(retryAfter).not.toBeNull();
    expect(Number(retryAfter)).toBeGreaterThan(0);
  });
});
