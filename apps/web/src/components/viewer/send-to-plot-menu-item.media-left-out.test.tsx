// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SendToPlotMenuItem } from "./send-to-plot-menu-item";
import { mediaLeftOutWarning } from "@/lib/suite/kvjob-media-left-out";

const suiteOn = vi.fn(() => true);
vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn: () => suiteOn() }));

// Nothing waits on this device here (send-to-plot-menu-item.waits.test.tsx).
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: async () => "" }));

const fetchMock = vi.fn();
let click: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  suiteOn.mockReturnValue(true);
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:job");
  URL.revokeObjectURL = vi.fn();
  click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  click.mockRestore();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

async function send(headers: Record<string, string>) {
  const onDone = vi.fn();
  fetchMock.mockResolvedValue(new Response("zip", { headers }));
  render(<SendToPlotMenuItem walkthroughId="w1" title="Collier NYC" onDone={onDone} />);
  await act(async () => {});
  await act(async () => {
    fireEvent.click(screen.getByRole("menuitem", { name: "Download job file (.kvjob)" }));
  });
  return onDone;
}

// #607: photos or videos left out of the job file were only named inside it.
describe("Send to Plot warns on screen when photos or videos are left out", () => {
  it("saves the file and keeps the menu open with a warning when some are left out", async () => {
    const onDone = await send({ "X-Kvjob-Media-Left-Out": "2" });

    expect(click).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(
      "Saved, but 2 photos, videos or recordings are left out of the job file. They stay in Walkthru.",
    );
  });

  it("says none are in the file when the photo list could not be read", async () => {
    const onDone = await send({ "X-Kvjob-Media-Left-Out": "all" });

    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(
      "Saved, but the walk's photos, videos and recordings could not be read, so none are in the job file. They stay in Walkthru.",
    );
  });

  it("closes as before when nothing is left out", async () => {
    const onDone = await send({});

    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("mediaLeftOutWarning", () => {
  it("names one photo or video", () => {
    expect(mediaLeftOutWarning("1")).toBe(
      "Saved, but 1 photo, video or recording is left out of the job file. It stays in Walkthru.",
    );
  });

  it("says nothing for no header, zero or junk", () => {
    expect(mediaLeftOutWarning(null)).toBeNull();
    expect(mediaLeftOutWarning("0")).toBeNull();
    expect(mediaLeftOutWarning("abc")).toBeNull();
  });
});
