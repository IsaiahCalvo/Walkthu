// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fileNameFrom } from "./export-download";
import { JobFileMenuItem } from "./job-file-menu-item";

// Nothing waits on this device here (job-file-menu-item.waits.test.tsx).
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: async () => "" }));

const fetchMock = vi.fn();
const row = () => screen.getByRole("menuitem", { name: "Save a copy of this document" });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:job");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("JobFileMenuItem", () => {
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
    render(<JobFileMenuItem walkthroughId="w 1" title="Collier NYC" />);
    await act(async () => {
      fireEvent.click(row());
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/walkthroughs/w%201/kvjob?redactions=list&copy=whole", { cache: "no-store" });
    expect(clicks).toEqual(["Collier NYC.kvjob"]);
    click.mockRestore();
  });

  it("says so when the file can't be made", async () => {
    fetchMock.mockResolvedValue(new Response("no", { status: 500 }));
    render(<JobFileMenuItem walkthroughId="w 1" title="Collier NYC" />);
    await act(async () => {
      fireEvent.click(row());
    });
    expect(screen.getByRole("alert").textContent).toBe("Could not make the job file. The problem is on our side, not yours. Try again in a minute.");
  });
});

describe("fileNameFrom", () => {
  it("prefers the UTF-8 name", () => {
    expect(fileNameFrom("attachment; filename=\"Caf_.kvjob\"; filename*=UTF-8''Caf%C3%A9.kvjob")).toBe("Café.kvjob");
    expect(fileNameFrom('attachment; filename="A.kvjob"')).toBe("A.kvjob");
    expect(fileNameFrom(null)).toBeNull();
  });
});
