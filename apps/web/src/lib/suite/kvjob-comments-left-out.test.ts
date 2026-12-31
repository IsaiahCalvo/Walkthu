import { describe, expect, it } from "vitest";
import { commentsLeftOutWarning, KVJOB_COMMENTS_LEFT_OUT_HEADER } from "./kvjob-comments-left-out";
import { packageResponse } from "./package-response";
import type { WalkPackageZipInput } from "./walk-package-zip";

const walk = (comments?: number): WalkPackageZipInput => ({
  walk: { id: "walk-1", name: "Office" }, floors: [], pageOrder: null, nodes: [], categories: [], pageLocations: [], comments, download: async () => null,
});

describe("comments and a job file (KAL-1055)", () => {
  it("says how many stay, and nothing when there are none", () => {
    expect(commentsLeftOutWarning("1")).toBe("1 comment stays in Walkthru.");
    expect(commentsLeftOutWarning("3")).toBe("3 comments stay in Walkthru.");
    for (const value of [null, "", "0", "-1", "x"]) expect(commentsLeftOutWarning(value)).toBeNull();
  });

  it("comes with the file", async () => {
    expect((await packageResponse(walk(2), {})).headers.get(KVJOB_COMMENTS_LEFT_OUT_HEADER)).toBe("2");
    expect((await packageResponse(walk(), {})).headers.has(KVJOB_COMMENTS_LEFT_OUT_HEADER)).toBe(false);
  });
});
