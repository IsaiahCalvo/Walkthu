import { expect, it } from "vitest";
import { homeLayerPresence } from "./use-layer-fade-over";

it("skips the drawing of Home only while a walk hides it", () => {
  expect(homeLayerPresence("__route__", "walk-1", null).style).toMatchObject({ visibility: "hidden", contentVisibility: "hidden" });
  expect(homeLayerPresence("__route__", "walk-1", "__route__").style).not.toHaveProperty("contentVisibility");
  expect(homeLayerPresence("__route__", "__route__", null).style).not.toHaveProperty("contentVisibility");
});
