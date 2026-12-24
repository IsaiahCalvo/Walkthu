// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SendToPlotMenuItem, fileNameFrom } from "./send-to-plot-menu-item";

const suiteOn = vi.fn(() => true);
vi.mock(import("@/lib/release-channel"), async (load) => ({
  ...await load(),
  isWebFeatureOn: () => suiteOn(),
}));

const upload = vi.hoisted(() => vi.fn());
vi.mock("@/lib/suite/suite-transfer", async (load) => ({
  ...await load<typeof import("@/lib/suite/suite-transfer")>(),
  uploadSuiteTransfer: upload,
}));

// Nothing waits on this device here (send-to-plot-menu-item.waits.test.tsx).
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: async () => "" }));

const fetchMock = vi.fn();

beforeEach(() => {
  suiteOn.mockReturnValue(true);
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:job");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

async function renderItem() {
  render(<SendToPlotMenuItem walkthroughId="w 1" title="Collier NYC" />);
  // The flag is read after mount.
  await act(async () => {});
}

describe("SendToPlotMenuItem", () => {
  it("offers direct sends and a local download without the suite flag", async () => {
    suiteOn.mockReturnValue(false);
    await renderItem();
    expect(screen.getAllByRole("menuitem")).toHaveLength(3);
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
      fireEvent.click(screen.getByRole("menuitem", { name: "Download job file (.kvjob)" }));
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/walkthroughs/w%201/kvjob", { cache: "no-store" });
    expect(clicks).toEqual(["Collier NYC.kvjob"]);
    expect(screen.getByRole("menuitem", { name: "Download job file (.kvjob)" })).toBeTruthy();
    click.mockRestore();
  });

  it("says so when the file can't be made", async () => {
    fetchMock.mockResolvedValue(new Response("no", { status: 500 }));
    await renderItem();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Download job file (.kvjob)" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Could not make the job file.");
  });
});

describe("fileNameFrom", () => {
  it("prefers the UTF-8 name", () => {
    expect(fileNameFrom("attachment; filename=\"Caf_.kvjob\"; filename*=UTF-8''Caf%C3%A9.kvjob")).toBe("Café.kvjob");
    expect(fileNameFrom('attachment; filename="A.kvjob"')).toBe("A.kvjob");
    expect(fileNameFrom(null)).toBeNull();
  });
});

it.each([
  ["Plot", "https://plot.kalvoe.com/?nightly=1&"],
  ["Survey", "https://survey-nightly.kalvoe.com/?"],
])("sends the job to its linked project and opens %s Nightly", async (app, url) => {
  vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
  const projectId = "00000000-0000-4000-8000-000000000011";
  const transferId = "00000000-0000-4000-8000-000000000022";
  const location = { href: "" };
  const popup = { location, opener: window, closed: false, close: vi.fn() };
  const open = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  const done = vi.fn();
  fetchMock.mockResolvedValueOnce(Response.json({
    projects: [{ id: projectId, name: "School fit-out", role: "owner" }],
    previousOffset: null, nextOffset: null, linkedProjectId: projectId,
  }))
    .mockResolvedValueOnce(new Response("ZIP"))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  upload.mockResolvedValueOnce(transferId);

  render(<SendToPlotMenuItem walkthroughId="walk" title="Site walk" onDone={done} />);
  fireEvent.click(screen.getByRole("menuitem", { name: `Send to ${app}` }));
  const send = await screen.findByRole("button", { name: `Send and open ${app}` });
  expect((screen.getByLabelText("Project") as HTMLSelectElement).value).toBe(projectId);
  await act(async () => { fireEvent.click(send); });
  expect(upload).toHaveBeenCalledWith({
    projectId, targetApp: app.toLowerCase(), title: "Site walk", blob: expect.any(Blob), sourceId: "walk",
  });
  expect(location.href).toBe(`${url}project=${projectId}&transfer=${transferId}`);
  expect(popup.opener).toBeNull();
  expect(done).toHaveBeenCalledOnce();
  expect(fetchMock).toHaveBeenCalledTimes(3);
  open.mockRestore();
});
