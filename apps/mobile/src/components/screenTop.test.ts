// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

// The web's React draws it here, so the code under test must use that one too.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) }));

import { TopBarContext, useScreenTop } from "./screenTop";

afterEach(cleanup);
function Screen() { return createElement("i", null, String(useScreenTop())); }

it("leaves room for the clock, but not a second time under a bar that already does", () => {
  expect(render(createElement(Screen)).container.textContent).toBe("59");
  cleanup();
  expect(render(createElement(TopBarContext.Provider, { value: true }, createElement(Screen))).container.textContent).toBe("0");
});
