// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CLAIM_KEY } from "@/lib/microsoft-drive";
import { GoogleDrivePicker } from "./google-drive-picker";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ functions: { invoke } }) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("connects, lists granted PDFs and downloads through sheet-sync without a Picker key", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const tab = { opener: {}, location: { href: "" }, closed: false, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  const consent = "https://accounts.google.com/consent";
  const download = "https://www.googleapis.com/drive/v3/files/plan-id?alt=media";
  invoke.mockImplementation(async (_endpoint, { body }) => ({
    data: {
      status: { google: { connected: false } },
      connect: { url: consent },
      claim: { ok: true },
      drivePickerToken: { accessToken: "list-token", appId: null },
      driveOpen: { accessToken: "pdf-token", downloadUrl: download, name: "Floor plan.pdf" },
    }[body.action as string],
    error: null,
  }));
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ files: [{ id: "plan-id", name: "Floor plan.pdf" }] }))
    .mockResolvedValueOnce(new Response("%PDF-1.7"));
  vi.stubGlobal("fetch", fetch);
  const picked = vi.fn();

  render(<GoogleDrivePicker onPicked={picked} onPickerVisibility={vi.fn()} />);
  const connect = screen.getByRole<HTMLButtonElement>("button", { name: "Connect Google Drive" });
  expect(connect.disabled).toBe(false);
  await act(async () => {});
  await act(async () => { fireEvent.click(connect); });
  expect(tab.location.href).toBe(consent);
  localStorage.setItem(CLAIM_KEY, JSON.stringify({ provider: "google", code: "TEST-CODE", at: Date.now() }));
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  vi.useRealTimers();
  fireEvent.click(await screen.findByRole("button", { name: "Floor plan.pdf" }));

  await waitFor(() => expect(picked).toHaveBeenCalledWith(expect.objectContaining({ name: "Floor plan.pdf", type: "application/pdf" })));
  expect(invoke.mock.calls.map(([name, options]) => [name, options.body.action, options.body.provider])).toEqual([
    ["sheet-sync", "status", "google"], ["sheet-sync", "connect", "google"], ["sheet-sync", "claim", "google"],
    ["sheet-sync", "drivePickerToken", "google"], ["sheet-sync", "driveOpen", "google"],
  ]);
  expect(invoke.mock.calls[4][1].body.itemId).toBe("plan-id");
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get("q")).toContain("application/pdf");
  expect(fetch.mock.calls[1][0].href).toBe(download);
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe("Bearer pdf-token");
});
