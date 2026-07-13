import { afterEach, describe, expect, it, vi } from "vitest";
import { createUuid } from "./ids";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("mobile ids", () => {
  it("creates server-compatible UUIDs without a native crypto implementation", () => {
    vi.stubGlobal("crypto", undefined);

    const ids = Array.from({ length: 10 }, () => createUuid());

    expect(new Set(ids)).toHaveLength(ids.length);
    for (const id of ids) {
      expect(id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    }
  });
});
