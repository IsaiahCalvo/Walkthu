import { describe, expect, it } from "vitest";
import { walkthroughLocalLayout, walkthroughStoragePath } from "./storage";

describe("walkthrough storage layout", () => {
  it("matches the mobile local folder contract", () => {
    expect(walkthroughLocalLayout("walkthrough-1")).toEqual({
      root: "walkthroughs/walkthrough-1",
      manifest: "walkthroughs/walkthrough-1/walkthrough.json",
      floorplans: "walkthroughs/walkthrough-1/floorplans",
      photos: "walkthroughs/walkthrough-1/media/photos",
      videos: "walkthroughs/walkthrough-1/media/videos",
      masterAudio: "walkthroughs/walkthrough-1/audio/master.m4a",
      transcripts: "walkthroughs/walkthrough-1/transcripts",
      annotations: "walkthroughs/walkthrough-1/annotations",
    });
  });

  it("creates versioned cloud paths without overwriting source files", () => {
    expect(
      walkthroughStoragePath({
        ownerId: "user-1",
        walkthroughId: "walkthrough-1",
        kind: "source",
        fileId: "asset-1",
        version: 3,
        filename: "Level 1.pdf",
      }),
    ).toBe("user-1/walkthrough-1/source/asset-1/v3/Level%201.pdf");
  });

  it("safely encodes a multi-word filename with hyphens (Plan 02-07 FIX 4)", () => {
    // Real-world filename reported by user: "Collier NYC - 120 East 23rd Street.pdf".
    // Spaces become %20, hyphens are NOT encoded by encodeURIComponent (RFC 3986
    // unreserved char), and `-` is also safe in Supabase Storage object names.
    // Crucially: the produced path contains no literal spaces — Supabase's
    // signed-URL signing path-decodes once before signing, so a literal-space
    // path would round-trip to a signing mismatch.
    const out = walkthroughStoragePath({
      ownerId: "user-1",
      walkthroughId: "wt-abc",
      kind: "source",
      fileId: "asset-1",
      version: 1,
      filename: "Collier NYC - 120 East 23rd Street.pdf",
    });
    expect(out).toBe(
      "user-1/wt-abc/source/asset-1/v1/Collier%20NYC%20-%20120%20East%2023rd%20Street.pdf",
    );
    expect(out).not.toContain(" "); // no literal spaces
    expect(out.split("/")).toHaveLength(6); // owner/wt/kind/asset/version/filename
  });
});
