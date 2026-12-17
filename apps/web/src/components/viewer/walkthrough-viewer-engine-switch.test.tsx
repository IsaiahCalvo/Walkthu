// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

const flags = vi.hoisted(() => new Set<string>());

vi.mock("@/lib/release-channel", async (original) => ({
  ...(await original<typeof import("@/lib/release-channel")>()),
  isWebFeatureOn: (key: string) => flags.has(key),
}));

// Every lazily loaded part renders as a marker, so the switch is all that runs.
vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicStub() {
      return <div data-testid="lazy-viewer" />;
    },
}));

import { WalkthroughViewer } from "./walkthrough-viewer";

afterEach(() => {
  cleanup();
  flags.clear();
});

describe("WalkthroughViewer engine switch (KAL-953)", () => {
  it("loads Survey's page engine viewer, and nothing of the react-pdf viewer, with survey-page-engine on", () => {
    flags.add("survey-page-engine");
    render(<WalkthroughViewer initialData={{ id: "w1" } as WalkthroughDetails} />);
    expect(screen.getByTestId("lazy-viewer")).toBeInTheDocument();
    expect(screen.queryByTestId("viewer-viewport")).not.toBeInTheDocument();
  });
});
