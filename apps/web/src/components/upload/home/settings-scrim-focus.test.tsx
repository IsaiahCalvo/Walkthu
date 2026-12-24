// @vitest-environment jsdom

import { useState } from "react";
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { SettingsView } from "./settings-view";
import type { SettingsUser } from "./home-types";
import { CreateTemplateForm } from "../templates/template-navigation";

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

function Home() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" aria-label="Open account menu">O</button>
      {open ? <SettingsView user={user} workspace={null} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

describe("A click outside a dialog keeps the focus hand-back (tester on 994)", () => {
  afterEach(() => cleanup());

  it("Settings: the scrim's press is held back from moving focus, its click closes, and focus is on your picture", () => {
    render(<Home />);
    const scrim = screen.getByRole("dialog").parentElement!;
    const down = createEvent.pointerDown(scrim);
    fireEvent(scrim, down);
    expect(down.defaultPrevented).toBe(true);
    // Survey closes on the click (the release), not the press.
    expect(screen.queryByRole("dialog")).not.toBeNull();
    fireEvent.click(scrim);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open account menu" }));
  });

  it("New template: the scrim's mousedown is held back too", () => {
    const onCancel = vi.fn();
    render(<CreateTemplateForm name="" pending={false} onNameChange={() => {}} onCancel={onCancel} onCreate={() => {}} />);
    const scrim = screen.getByRole("dialog").parentElement!;
    const down = createEvent.mouseDown(scrim);
    fireEvent(scrim, down);
    expect(down.defaultPrevented).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
