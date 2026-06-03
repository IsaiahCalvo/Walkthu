import { describe, expect, it } from "vitest";
import {
  assertSafeTipTapContent,
  assertSafeTipTapContentJsonString,
} from "./tiptap-content-security";

describe("TipTap content security", () => {
  it("rejects temporary and signed image URLs", () => {
    expect(
      assertSafeTipTapContent({
        type: "doc",
        content: [
          {
            type: "image",
            attrs: {
              src: "https://example.supabase.co/storage/v1/object/sign/walkthrough-assets/file.png?token=secret",
            },
          },
        ],
      }),
    ).toEqual({
      ok: false,
      reason:
        "Notes cannot store temporary, signed, data, or external image URLs.",
    });

    expect(
      assertSafeTipTapContentJsonString(
        JSON.stringify({
          type: "doc",
          content: [{ type: "image", attrs: { src: "blob:local" } }],
        }),
      ),
    ).toEqual({
      ok: false,
      reason:
        "Notes cannot store temporary, signed, data, or external image URLs.",
    });
  });

  it("allows app-routed image sources and plain text documents", () => {
    expect(
      assertSafeTipTapContent({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "ok" }] },
          { type: "image", attrs: { src: "/api/media-assets/asset-1/file" } },
        ],
      }),
    ).toEqual({ ok: true });
    expect(assertSafeTipTapContentJsonString("plain text")).toEqual({ ok: true });
  });
});
