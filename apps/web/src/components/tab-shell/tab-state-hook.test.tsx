// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useTabState } from "./tab-state";

afterEach(cleanup);

describe("useTabState activation", () => {
  it("preserves state identity when the requested tab is already active", () => {
    const { result } = renderHook(() => useTabState());
    const before = result.current;

    act(() => result.current.setActive(0));

    expect(result.current).toBe(before);
  });
});
