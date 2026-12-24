// @vitest-environment jsdom

import { StrictMode, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { SettingsView } from "./settings-view";
import type { SettingsUser } from "./home-types";

vi.mock("./settings-account-section", () => ({ AccountSection: () => <div>Account settings</div> }));
vi.mock("./settings-appearance-section", () => ({ AppearanceSection: () => <div>Appearance settings</div> }));
vi.mock("./settings-capture-section", () => ({ CaptureAudioSection: () => <div>Capture settings</div> }));
vi.mock("./settings-manage-account-section", () => ({ ManageAccountSection: () => <div>Manage account settings</div> }));
vi.mock("./connected-services", () => ({ ConnectedServices: () => <div>Connected services</div> }));

const user: SettingsUser = {
  id: "user-1",
  email: "owner@example.com",
  verifiedDeletionEmail: "owner@example.com",
  displayName: "Owner",
  preferences: DEFAULT_USER_PREFERENCES,
  accountPlan: "free",
  billingPlanId: "free",
};

let bump: () => void = () => {};

function Home() {
  const [open, setOpen] = useState(true);
  const [, setTick] = useState(0);
  bump = () => setTick((n) => n + 1);
  return (
    <>
      <button type="button" aria-label="Open account menu">O</button>
      {/* A fresh onClose each render, as Home passes it. */}
      {open ? <SettingsView user={user} workspace={null} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

describe("Settings focus (KAL-917, as Survey)", () => {
  afterEach(() => cleanup());

  it("keeps focus on × when Home re-renders, and gives it back to your picture on Escape", () => {
    render(<StrictMode><Home /></StrictMode>);
    const close = screen.getByRole("button", { name: "Close settings" });
    expect(document.activeElement).toBe(close);
    const field = document.createElement("input");
    close.closest("[role=dialog]")!.appendChild(field);
    field.focus();
    act(() => bump());
    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open account menu" }));
  });

  it("gives focus back to your picture when × closes it", () => {
    render(<StrictMode><Home /></StrictMode>);
    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open account menu" }));
  });
});
