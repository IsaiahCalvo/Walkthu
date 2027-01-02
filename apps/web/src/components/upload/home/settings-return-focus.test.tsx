// @vitest-environment jsdom

import { StrictMode, useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { SettingsView } from "./settings-view";
import type { SettingsUser } from "./home-types";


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
      {open ? <SettingsView user={user} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

describe("Settings focus (KAL-917, as Survey)", () => {
  afterEach(() => cleanup());

  it("starts on the section on screen, keeps focus when Home re-renders, and gives it back to your picture on Escape", () => {
    render(<StrictMode><Home /></StrictMode>);
    const first = within(screen.getByRole("navigation", { name: "Settings sections" })).getAllByRole("button")[0]!;
    expect(document.activeElement).toBe(first);
    const field = document.createElement("input");
    first.closest("[role=dialog]")!.appendChild(field);
    field.focus();
    act(() => bump());
    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open account menu" }));
  });

  it("gives focus back to your picture when × closes it", () => {
    render(<StrictMode><Home /></StrictMode>);
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]!);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open account menu" }));
  });
});
