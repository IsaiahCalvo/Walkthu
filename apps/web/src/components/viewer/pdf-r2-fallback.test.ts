import { describe, expect, it, vi } from "vitest";
import {
  isR2Link,
  pdfFallbackFileUrl,
  reportMissingR2Copy,
} from "./pdf-r2-fallback";

const R2_URL =
  "https://acct.r2.cloudflarestorage.com/walkthru-files/walkthrough-assets/o/w/source/a/v1/Plan.pdf?X-Amz-Signature=abc";

describe("pdf R2 fallback", () => {
  it("knows an R2 link from any other link", () => {
    expect(isR2Link(R2_URL)).toBe(true);
    expect(isR2Link("https://x.supabase.co/storage/v1/object/sign/a.pdf")).toBe(false);
    expect(isR2Link("/api/floor-assets/a/file?v=1")).toBe(false);
    expect(isR2Link("not a url")).toBe(false);
  });

  it("falls back to the app's file route only after an R2 link failed", () => {
    expect(pdfFallbackFileUrl(R2_URL, "asset-1", "o/w/source/a/v1/Plan.pdf")).toMatch(
      /^\/api\/floor-assets\/asset-1\/file\?v=[0-9a-z]+$/,
    );
    expect(
      pdfFallbackFileUrl("https://x.supabase.co/signed.pdf", "asset-1", "p.pdf"),
    ).toBeNull();
    expect(pdfFallbackFileUrl(R2_URL, "", "p.pdf")).toBeNull();
  });

  it("tells the server about the missing copy and swallows failures", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("offline");
    });
    reportMissingR2Copy("asset 1", fetchImpl as unknown as typeof fetch);
    await Promise.resolve();
    expect(fetchImpl).toHaveBeenCalledWith("/api/floor-assets/asset%201/r2-miss", {
      method: "POST",
      keepalive: true,
    });
  });
});
