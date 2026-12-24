// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useLastGroupTool } from "./use-last-group-tool";

const tools = [{ id: "pen" }, { id: "highlighter" }];
afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("opens a group on the last tool used, and keeps it for the next visit", () => {
  const { result, rerender } = renderHook(({ tool }) => useLastGroupTool(tool, tools, "last-draw"), {
    initialProps: { tool: "select" },
  });
  expect(result.current).toBe("pen");
  rerender({ tool: "highlighter" });
  rerender({ tool: "select" });
  expect(result.current).toBe("highlighter");
  cleanup();
  expect(renderHook(() => useLastGroupTool("select", tools, "last-draw")).result.current).toBe("highlighter");
});

it("starts on the first tool when the kept one is gone", () => {
  localStorage.setItem("last-draw", "quill");
  expect(renderHook(() => useLastGroupTool("select", tools, "last-draw")).result.current).toBe("pen");
});
