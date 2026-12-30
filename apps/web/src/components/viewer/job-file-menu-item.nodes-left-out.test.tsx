// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { JobFileMenuItem } from "./job-file-menu-item";
import { saveBlob } from "./export-download";

vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));
// Nothing waits on this device here (job-file-menu-item.waits.test.tsx).
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: async () => "" }));
vi.mock("./export-download", () => ({ fileNameFrom: () => null, saveBlob: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([1, 3])("warns that %s uncategorized Nodes stayed in Walkthru and still saves the job (#655)", async (count) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("zip", { headers: {
    "X-Kvjob-Nodes-Left-Out": String(count),
    "X-Kvjob-Media-Left-Out": "2",
  } })));
  const onDone = vi.fn();
  render(<JobFileMenuItem walkthroughId="walk" title="Plan" onDone={onDone} />);
  fireEvent.click(screen.getByRole("menuitem", { name: "Save a copy of this document" }));
  const warning = await screen.findByTestId("job-file-warning");
  expect(warning.textContent).toContain(count === 1 ? "1 Node has no Category" : "3 Nodes have no Category");
  expect(warning.textContent).toContain("2 photos, videos or recordings");
  expect(saveBlob).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ size: 3 }), "Plan.kvjob");
  expect(onDone).not.toHaveBeenCalled();
});
