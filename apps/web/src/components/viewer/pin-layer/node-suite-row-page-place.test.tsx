// @vitest-environment jsdom
// KAL-978: the Location row is on for everyone, so a Node on a page with no
// Building, Wing or Floor shows only its Location, as the phone app does.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("./node-change-outbox", () => ({ saveNodeChange: vi.fn(), getPendingNodeChange: () => undefined }));
vi.mock("../viewer-mode", () => ({ useIsReadonly: () => false }));

import { NodeSuiteRow } from "./node-suite-row";

afterEach(cleanup);

it("shows the page's place when it has one", () => {
  render(
    <NodeSuiteRow
      walkthroughId="w"
      node={{ id: "a", location: null, building: "Main", wing: "East", floorLabel: "Level 1" }}
    />,
  );
  expect(screen.getByTestId("node-page-location").textContent).toBe("Main \u00b7 East \u00b7 Level 1");
});

it("shows no line about a place the page does not have", () => {
  render(
    <NodeSuiteRow
      walkthroughId="w"
      node={{ id: "b", location: null, building: null, wing: null, floorLabel: null }}
    />,
  );
  expect(screen.getByTestId("node-location-input")).toBeTruthy();
  expect(screen.queryByTestId("node-page-location")).toBeNull();
});
