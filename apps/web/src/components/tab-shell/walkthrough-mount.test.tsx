// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WalkthroughMount } from "./walkthrough-mount";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.__walkthroughPayloadRegistry?.clear();
});

describe("WalkthroughMount", () => {
  it("shows the viewer-shaped shell before initial details resolve", async () => {
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:walk-1-preview");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input) => {
        const url = String(input);
        if (url.endsWith("/first-page-preview")) {
          return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
            status: 200,
            headers: { "Content-Type": "image/jpeg" },
          });
        }
        return new Response(JSON.stringify({ details: walkthroughDetails() }), {
          status: 200,
        });
      },
    );

    render(<WalkthroughMount walkthroughId="walk-1" />);

    expect(screen.getByLabelText("Loading walkthrough")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/walkthroughs/walk-1/details?level=initial",
      { signal: expect.any(AbortSignal) },
    );
    await waitFor(() =>
      expect(screen.getByTestId("pdf-first-page-preview").getAttribute("src")).toBe(
        "blob:walk-1-preview",
      ),
    );
    // The preview can show before the details arrive; the payload carries it
    // only once both are in, so wait for that too rather than assume an order.
    await waitFor(() =>
      expect(
        window.__walkthroughPayloadRegistry?.get("walk-1")?.floors[0]
          ?.floor_assets[0]?.preview?.url,
      ).toBe("blob:walk-1-preview"),
    );
    expect(
      fetchMock.mock.calls.filter(([url]) =>
        String(url).endsWith("/first-page-preview"),
      ),
    ).toHaveLength(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(document.querySelector('link[rel="preload"][as="image"]')).toBeNull();
  });

  it("shows a not-found state for inaccessible walkthroughs", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 404 }),
    );

    render(<WalkthroughMount walkthroughId="missing" />);

    expect(await screen.findByText("Walkthrough not found")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("says a walk in Archive is there, not an empty new walk (#1079)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ reason: "archived" }, { status: 404 }),
    );

    render(<WalkthroughMount walkthroughId="archived" />);

    expect(await screen.findByText("This walkthrough is in Archive")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to Home" })).toBeTruthy();
    expect(screen.queryByText("Walkthrough not found")).toBeNull();
  });

  it("retries transient failures", async () => {
    let detailsAttempts = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).endsWith("/first-page-preview")) {
        return new Response(null, { status: 404 });
      }
      detailsAttempts += 1;
      return detailsAttempts === 1
        ? new Response(null, { status: 500 })
        : new Response(JSON.stringify({ details: walkthroughDetails() }), {
            status: 200,
          });
    });

    render(<WalkthroughMount walkthroughId="walk-1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(detailsAttempts).toBe(2));
  });

  it("aborts the detail request when unmounted", () => {
    let requestSignal: AbortSignal | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      requestSignal = init?.signal ?? undefined;
      return new Promise(() => {});
    });

    const view = render(<WalkthroughMount walkthroughId="walk-1" />);
    view.unmount();

    expect(requestSignal?.aborted).toBe(true);
  });

  it("does not let a hung preview request block the native viewer payload", async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).endsWith("/first-page-preview")) {
        return new Promise<Response>(() => {});
      }
      return new Response(JSON.stringify({ details: walkthroughDetails() }), {
        status: 200,
      });
    });

    render(<WalkthroughMount walkthroughId="walk-1" />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(999);
    });
    expect(window.__walkthroughPayloadRegistry?.has("walk-1")).not.toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(window.__walkthroughPayloadRegistry?.get("walk-1")?.id).toBe("walk-1");
    vi.useRealTimers();
  });
});

function walkthroughDetails() {
  return {
    id: "walk-1",
    name: "Walkthrough",
    address: null,
    status: "draft",
    updated_at: "2026-07-09T00:00:00Z",
    owner_id: "user-1",
    detailLevel: "initial" as const,
    floors: [
      {
        id: "floor-1",
        name: "Floor 1",
        level_index: 0,
        active_asset_id: "pdf-1",
        floor_assets: [
          {
            id: "pdf-1",
            kind: "source",
            format: "pdf",
            storage_path: "floors/plan.pdf",
            original_filename: "plan.pdf",
            width: null,
            height: null,
            preview: {
              assetId: "preview-1",
              url: "/api/walkthroughs/walk-1/first-page-preview",
              width: 990,
              height: 1280,
            },
          },
        ],
      },
    ],
    shares: [],
    nodes: [],
    nodeTypes: [],
    templates: [],
    mediaAssets: [],
    notes: [],
    audioRecordings: [],
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
    nodeMedia: {},
    nodeAudio: {},
    globalMedia: [],
    nodeNotes: {},
    walkthroughNotes: null,
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage: {},
  };
}
