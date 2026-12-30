// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { JobFileMenuItem } from "./job-file-menu-item";

const first = vi.hoisted(() => ({ sendWorkFirst: vi.fn() }));
vi.mock("@/lib/send-work-first", () => first);
vi.mock("./export-download", () => ({ fileNameFrom: () => null, saveBlob: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("makes the job file only after this device's work has gone up, and says what didn't (KAL-1005)", async () => {
  let gone!: (warning: string) => void;
  first.sendWorkFirst.mockImplementationOnce(() => new Promise<string>((resolve) => (gone = resolve)));
  const fetchMock = vi.fn(async () => new Response("zip"));
  vi.stubGlobal("fetch", fetchMock);
  render(<JobFileMenuItem walkthroughId="walk" title="Plan" />);
  const download = screen.getByRole("menuitem", { name: "Save a copy of this document" });
  fireEvent.click(download);
  expect(download.getAttribute("aria-busy")).toBe("true");
  expect(fetchMock).not.toHaveBeenCalled();
  gone("2 changes on this device are left out.");
  expect((await screen.findByTestId("job-file-warning")).textContent).toContain("2 changes on this device");

  // A second press makes a new file: more may be on the server now.
  first.sendWorkFirst.mockResolvedValueOnce("");
  fireEvent.click(download);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByTestId("job-file-warning")).toBeNull());
});
