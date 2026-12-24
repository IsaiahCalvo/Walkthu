// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SendToPlotMenuItem } from "./send-to-plot-menu-item";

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
