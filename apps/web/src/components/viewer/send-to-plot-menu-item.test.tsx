// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SendToPlotMenuItem, fileNameFrom } from "./send-to-plot-menu-item";

const suiteOn = vi.fn(() => true);
vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn: () => suiteOn() }));

const fetchMock = vi.fn();

beforeEach(() => {
  suiteOn.mockReturnValue(true);
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:job");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

async function renderItem() {
  render(<SendToPlotMenuItem walkthroughId="w 1" title="Collier NYC" />);
  // The flag is read after mount.
  await act(async () => {});
}

describe("SendToPlotMenuItem", () => {
  it("stays hidden without the suite flag", async () => {
    suiteOn.mockReturnValue(false);
    await renderItem();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("downloads the job file under the server's name", async () => {
    const clicks: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download);
    });
    fetchMock.mockResolvedValue(
      new Response("zip", {
        headers: { "Content-Disposition": "attachment; filename=\"Collier NYC.kvjob\"; filename*=UTF-8''Collier%20NYC.kvjob" },
      }),
    );
    await renderItem();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Send to Plot (.kvjob)" }));
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/walkthroughs/w%201/kvjob", { cache: "no-store" });
    expect(clicks).toEqual(["Collier NYC.kvjob"]);
    expect(screen.getByRole("menuitem", { name: "Send to Plot (.kvjob)" })).toBeTruthy();
    click.mockRestore();
  });

  it("says so when the file can't be made", async () => {
    fetchMock.mockResolvedValue(new Response("no", { status: 500 }));
    await renderItem();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Send to Plot (.kvjob)" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("We couldn't make the job file. Try again.");
  });
});

describe("fileNameFrom", () => {
  it("prefers the UTF-8 name", () => {
    expect(fileNameFrom("attachment; filename=\"Caf_.kvjob\"; filename*=UTF-8''Caf%C3%A9.kvjob")).toBe("Café.kvjob");
    expect(fileNameFrom('attachment; filename="A.kvjob"')).toBe("A.kvjob");
    expect(fileNameFrom(null)).toBeNull();
  });
});
