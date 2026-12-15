// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ImportDocumentOptions } from "./ImportDocumentOptions";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
const mocks = vi.hoisted(() => ({ net: vi.fn(), open: vi.fn(), blank: vi.fn(), opened: vi.fn(), channel: vi.fn() }));
vi.mock("@react-native-community/netinfo", () => ({ default: { fetch: mocks.net } }));
vi.mock("react-native", () => ({
  Linking: { openURL: mocks.open }, Text: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/appearance", () => ({ useTheme: () => ({ type: {} }) }));
vi.mock("@/lib/releaseChannel", () => ({ mobileReleaseChannel: mocks.channel }));
vi.mock("@/lib/env", () => ({ mobileAppUrl: () => "https://test.invalid/?ignored=1" }));
vi.mock("@/components/ui", () => ({
  SectionLabel: ({ children }: { children: ReactNode }) => children,
  Button: ({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) =>
    createElement("button", { disabled, onClick: onPress }, label),
}));

function mount() {
  const controller = new AbortController();
  render(createElement(ImportDocumentOptions, { signal: controller.signal, onBlank: mocks.blank, onOpened: mocks.opened }));
  return controller;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.channel.mockReturnValue("stable");
  mocks.net.mockResolvedValue({ isConnected: true });
  mocks.open.mockResolvedValue(undefined);
});
afterEach(cleanup);

it.each([
  ["Survey", "survey"], ["Plot", "plot"], ["File from this device", "file"],
  ["Google Drive", "drive"], ["OneDrive / SharePoint", "microsoft"],
])("opens only the selected %s picker on the web", async (label, source) => {
  mount();
  fireEvent.click(screen.getByText(label));
  await waitFor(() => expect(mocks.opened).toHaveBeenCalledOnce());
  expect(mocks.open).toHaveBeenCalledExactlyOnceWith(`https://test.invalid/?importSource=${source}`);
  expect(mocks.blank).not.toHaveBeenCalled();
});

it("keeps blank creation available offline and retries the source on reconnect", async () => {
  mocks.net.mockResolvedValueOnce({ isInternetReachable: false });
  mocks.channel.mockReturnValue("nightly");
  mount();
  fireEvent.click(screen.getByText("Plot"));
  await screen.findByText(/You’re offline/);
  expect(mocks.open).not.toHaveBeenCalled();
  expect(screen.getByText<HTMLButtonElement>("New document").disabled).toBe(false);
  fireEvent.click(screen.getByText("Plot"));
  await waitFor(() => expect(mocks.opened).toHaveBeenCalledOnce());
  expect(mocks.open).toHaveBeenCalledExactlyOnceWith("https://walkthru-nightly.kalvoe.com/?importSource=plot");
});

it("honors Cancel during a delayed connectivity check and rejects double taps", async () => {
  const gate = Promise.withResolvers<{ isConnected: boolean }>();
  mocks.net.mockReturnValueOnce(gate.promise);
  const controller = mount();
  fireEvent.click(screen.getByText("Survey"));
  fireEvent.click(screen.getByText("Plot"));
  await waitFor(() => expect(mocks.net).toHaveBeenCalledOnce());
  controller.abort();
  await act(async () => gate.resolve({ isConnected: true }));
  expect(mocks.open).not.toHaveBeenCalled();
  expect(mocks.opened).not.toHaveBeenCalled();
});

it("allows retry or a local blank document after browser launch fails", async () => {
  mocks.open.mockRejectedValueOnce(new Error("No handler"));
  mount();
  fireEvent.click(screen.getByText("Survey"));
  await screen.findByText(/Couldn’t open Walkthru/);
  expect(mocks.opened).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("New document"));
  expect(mocks.blank).toHaveBeenCalledOnce();
});
