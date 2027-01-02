// @vitest-environment jsdom

import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/upload/home/home-pointer", async (original) => ({
  ...(await original<typeof import("@/components/upload/home/home-pointer")>()),
  useHomePhone: () => true,
}));
vi.mock("@/lib/native-shell-session", async (original) => ({
  ...(await original<typeof import("@/lib/native-shell-session")>()),
  inNativeShell: () => true,
}));
vi.mock("@/lib/device-cache/live-thumbnail-cache", async (original) => ({
  ...(await original<typeof import("@/lib/device-cache/live-thumbnail-cache")>()),
  loadLiveThumbnail: async () => null,
}));
vi.mock("@/lib/device-walkthrough/store", async (original) => ({
  ...(await original<typeof import("@/lib/device-walkthrough/store")>()),
  readDeviceWalkthroughBytes: async () => null,
}));

import type { DeviceWalkthrough } from "@/lib/device-walkthrough/model";
import type { HomeSection } from "@/components/upload/home/home-types";
import { DevicePhoneHome } from "./device-phone-home";

const file = (id: string, name: string) => ({
  id,
  name,
  createdAt: "2026-12-23T00:00:00Z",
  updatedAt: "2026-12-23T00:00:00Z",
  size: 10,
}) as unknown as DeviceWalkthrough;

function show(files: DeviceWalkthrough[]) {
  const onDelete = vi.fn();
  const onOpen = vi.fn();
  function Home() {
    const [section, setSection] = useState<HomeSection>("home");
    const [services, setServices] = useState(false);
    return (
      <DevicePhoneHome files={files} busy={false} overWalk={false} section={section} onSection={(next) => { setServices(false); setSection(next); }}
        services={services} onServices={() => { setServices(true); setSection("settings"); }}
        onOpen={onOpen} onAddFile={() => {}} onRename={() => {}} onDelete={onDelete} />
    );
  }
  render(<Home />);
  return { onDelete, onOpen };
}

function deleteFromMenu(name: string) {
  const row = screen.getAllByTestId("device-file-row").find((node) => node.textContent?.includes(name))!;
  fireEvent.click(within(row).getByRole("button", { name: /actions|more/i }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Delete from this device" }));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Home in the phone app with no account", () => {
  it("lists the files on this device with Home's tabs at the foot", () => {
    show([file("a", "Level 1"), file("b", "Level 2")]);
    expect(screen.getAllByTestId("device-file-row")).toHaveLength(2);
    expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("2 files");
    expect(screen.getByTestId("phone-home-tabs")).toBeTruthy();
    expect(screen.getAllByTestId("device-file-row")[0].textContent).toContain("On this device");
  });

  it("puts a deleted file back on Undo, and deletes it once Undo is gone", () => {
    const { onDelete } = show([file("a", "Level 1"), file("b", "Level 2")]);
    deleteFromMenu("Level 1");
    expect(screen.getAllByTestId("device-file-row")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getAllByTestId("device-file-row")).toHaveLength(2);
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(onDelete).not.toHaveBeenCalled();

    deleteFromMenu("Level 2");
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(onDelete).toHaveBeenCalledWith(["b"]);
  });

  it("says that Projects need an account, with the way to sign in", () => {
    show([]);
    fireEvent.click(within(screen.getByTestId("phone-home-tabs")).getByRole("button", { name: "Projects" }));
    expect(screen.getByText("No projects yet")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "New project" })[0]);
    expect(screen.getByText(/Projects need a free account/)).toBeTruthy();
  });

  it("has a page behind every tab, Library too", () => {
    show([]);
    const tabs = within(screen.getByTestId("phone-home-tabs"));
    for (const [tab, words] of [["Projects", "No projects yet"], ["Templates", "No templates yet"], ["Library", "Your library is empty"]]) {
      fireEvent.click(tabs.getByRole("button", { name: tab }));
      expect(screen.getByText(words)).toBeTruthy();
    }
  });

  it("opens the account menu, Archive and Settings from the Guest face", async () => {
    show([]);
    const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
    openMenu();
    expect(screen.getByRole("menuitem", { name: "Sign in" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
    expect(screen.getByText("Nothing in Archive")).toBeTruthy();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings / Account" }));
    expect(await screen.findByRole("dialog", { name: /Settings/ })).toBeTruthy();
    // It stands over the page it was asked for from.
    expect(screen.getByText("Nothing in Archive")).toBeTruthy();
  });
});
