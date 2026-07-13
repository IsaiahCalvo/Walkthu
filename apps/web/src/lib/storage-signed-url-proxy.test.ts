import { describe, expect, it } from "vitest";
import { unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import {
  createStorageSignedUrlRewrite,
  isStorageSignedUrlProxyPath,
  toSameOriginStorageSignedUrl,
} from "./storage-signed-url-proxy";

describe("signed Storage URL proxy", () => {
  it("converts only configured-origin signed object URLs with a token", () => {
    expect(
      toSameOriginStorageSignedUrl(
        "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=signed&download=plan.pdf",
        "https://project.supabase.co",
      ),
    ).toBe(
      "/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=signed&download=plan.pdf",
    );

    expect(
      toSameOriginStorageSignedUrl(
        "https://attacker.test/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=signed",
        "https://project.supabase.co",
      ),
    ).toBe(
      "https://attacker.test/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=signed",
    );
    expect(
      toSameOriginStorageSignedUrl(
        "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf",
        "https://project.supabase.co",
      ),
    ).toBe(
      "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf",
    );
  });

  it("locks the rewrite to the configured origin and signed bucket prefix", () => {
    expect(
      createStorageSignedUrlRewrite("https://project.supabase.co/rest/v1"),
    ).toEqual({
      source: "/storage/v1/object/sign/walkthrough-assets/:path*",
      destination:
        "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/:path*",
    });
    expect(createStorageSignedUrlRewrite("javascript:alert(1)")).toBeNull();

    expect(
      isStorageSignedUrlProxyPath(
        "/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf",
      ),
    ).toBe(true);
    expect(
      isStorageSignedUrlProxyPath(
        "/storage/v1/object/public/walkthrough-assets/floors/plan.pdf",
      ),
    ).toBe(false);
  });

  it("preserves signed tokens while masking the external Storage origin", async () => {
    const rewrite = createStorageSignedUrlRewrite(
      "https://project.supabase.co",
    );
    expect(rewrite).not.toBeNull();

    const response = await unstable_getResponseFromNextConfig({
      url:
        "https://walkthru.tools/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=signed&download=plan.pdf",
      nextConfig: {
        async rewrites() {
          return [rewrite!];
        },
      },
    });

    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://project.supabase.co/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=signed&download=plan.pdf",
    );
  });
});
