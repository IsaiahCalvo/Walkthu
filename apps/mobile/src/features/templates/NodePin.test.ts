// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
const seen = vi.hoisted(() => ({ onError: null as null | (() => void) }));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: unknown }) => children,
  Text: ({ children }: { children?: unknown }) => createElement("span", { "data-glyph": "1" }, children as string),
  Image: ({ onError }: { onError: () => void }) => {
    seen.onError = onError;
    return createElement("img");
  },
}));
vi.mock("@/theme", () => ({ fonts: { monoMedium: "mono" } }));

import { NodePin } from "./NodePin";
import type { NodeLook } from "@/lib/templateAppearance";

it("falls back to the glyph when the icon fails to load", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  const root = createRoot(host);
  const look: NodeLook = { name: "Camera", color: "#ff0000", fill: null, textColor: null, glyph: null, iconUrl: "https://example.test/icon.png" };
  act(() => root.render(createElement(NodePin, { look })));
  expect(host.querySelector("img")).not.toBeNull();
  act(() => seen.onError?.());
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector("[data-glyph]")?.textContent).toBe("C");
  act(() => root.unmount());
});
