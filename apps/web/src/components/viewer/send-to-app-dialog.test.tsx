// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { KVJOB_MEDIA_LEFT_OUT_HEADER } from "@/lib/suite/kvjob-media-left-out";
import { SendToAppDialog } from "./send-to-app-dialog";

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

  render(<SendToAppDialog walkthroughId="walk" title="Site walk" target={app === "Plot" ? "plot" : "survey"} onClose={done} onLateNews={vi.fn()} />);
  expect(screen.getByRole("dialog", { name: `Send to ${app}` }).textContent).toContain("Site walk");
  // The project the walk is in already comes picked.
  await waitFor(() => expect(screen.getByRole("button", { name: "Project" }).textContent).toBe("School fit-out"));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Send" })); });
  expect(upload).toHaveBeenCalledWith({
    projectId, targetApp: app.toLowerCase(), title: "Site walk", blob: expect.any(Blob), sourceId: "walk",
  });
  expect(location.href).toBe(`${url}project=${projectId}&transfer=${transferId}`);
  expect(popup.opener).toBeNull();
  expect(done).toHaveBeenCalledOnce();
  expect(fetchMock).toHaveBeenCalledTimes(3);
  open.mockRestore();
});

const page = (projects: { id: string; name: string; role: string }[], nextOffset: number | null = null) =>
  Response.json({ projects, previousOffset: null, nextOffset });
const show = (props: Partial<Parameters<typeof SendToAppDialog>[0]> = {}) =>
  render(<SendToAppDialog walkthroughId="walk" title="Site walk" target="plot" onClose={vi.fn()} onLateNews={vi.fn()} {...props} />);
const pick = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name: "Project" }));
  fireEvent.click(screen.getByRole("option", { name }));
};
const sendButton = () => screen.getByRole("button", { name: /^Send/ }) as HTMLButtonElement;

it("lists every project you can edit, past the server's first fifty", async () => {
  fetchMock
    .mockResolvedValueOnce(page([{ id: "a", name: "First", role: "owner" }, { id: "b", name: "Read only", role: "viewer" }], 50))
    .mockResolvedValueOnce(page([{ id: "c", name: "Fifty-first", role: "editor" }]));
  show();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Project" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByRole("button", { name: "Project" }).textContent).toBe("Choose a project"));
  fireEvent.click(screen.getByRole("button", { name: "Project" }));
  expect(screen.getAllByRole("option").map((row) => row.textContent)).toEqual(["First", "Fifty-first", "New project…"]);
  expect(sendButton().disabled).toBe(true);
});

it("makes a new project on the way, and a refusal stays in the window with the project picked", async () => {
  const popup = { location: { href: "" }, opener: window, closed: false, close: vi.fn() };
  const open = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  fetchMock
    .mockResolvedValueOnce(page([]))
    .mockResolvedValueOnce(new Response("ZIP"))
    .mockResolvedValueOnce(Response.json({ id: "new-1", name: "Lobby" }))
    .mockRejectedValueOnce(new TypeError("Failed to fetch"));
  show();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  pick("New project…");
  const name = screen.getByRole("textbox", { name: "Project name" });
  expect(document.activeElement).toBe(name);
  expect(sendButton().disabled).toBe(true);
  fireEvent.change(name, { target: { value: "Lobby" } });
  await act(async () => { fireEvent.click(sendButton()); });
  expect((await screen.findByRole("alert")).textContent).toBe("Could not send the job file. We can’t reach the server. Check your connection and try again.");
  expect(popup.close).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Project" }).textContent).toBe("Lobby");
  expect(sendButton().disabled).toBe(false);
  open.mockRestore();
});

it("says what was left out, and gives the link when the browser stopped the new tab", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const onClose = vi.fn();
  fetchMock
    .mockResolvedValueOnce(page([{ id: "a", name: "First", role: "owner" }]))
    .mockResolvedValueOnce(new Response("ZIP", { headers: { [KVJOB_MEDIA_LEFT_OUT_HEADER]: "2" } }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  upload.mockResolvedValueOnce("t1");
  show({ onClose });
  await waitFor(() => expect(screen.getByRole("button", { name: "Project" }).textContent).toBe("Choose a project"));
  pick("First");
  await act(async () => { fireEvent.click(sendButton()); });
  expect((screen.getByRole("link", { name: "Open Plot" }) as HTMLAnchorElement).href).toContain("project=a&transfer=t1");
  expect(screen.getByTestId("send-to-app-warning").textContent).toMatch(/2/);
  expect(onClose).not.toHaveBeenCalled();
  open.mockRestore();
});

it("still says a send failed when its window was closed first", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const onLateNews = vi.fn();
  let fail = (_reason: unknown) => {};
  fetchMock
    .mockResolvedValueOnce(page([{ id: "a", name: "First", role: "owner" }]))
    .mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  const { unmount } = show({ onLateNews });
  await waitFor(() => expect(screen.getByRole("button", { name: "Project" }).textContent).toBe("Choose a project"));
  pick("First");
  fireEvent.click(sendButton());
  expect(sendButton().textContent).toBe("Sending…");
  unmount();
  await act(async () => { fail(new Error("Could not make the job file.")); });
  expect(onLateNews).toHaveBeenCalledWith("Could not make the job file.", "error");
  open.mockRestore();
});

it("offers to try again when the projects don't load", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 })).mockResolvedValueOnce(page([{ id: "a", name: "First", role: "owner" }]));
  show();
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load your projects.");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  pick("First");
  expect(sendButton().disabled).toBe(false);
});
