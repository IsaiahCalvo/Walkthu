// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/phone-layout", async (original) => ({
  ...(await original<typeof import("@/lib/phone-layout")>()),
  usePhoneLayout: () => phone.on,
}));

import { PhoneWalkFrameProvider } from "@/components/viewer/phone-walk-frame";
import { WalkthroughLoading } from "./walkthrough-loading";

afterEach(() => {
  cleanup();
});

describe("WalkthroughLoading (Survey's QuietLoading, KAL-850)", () => {
  it("keeps calm chrome with no pulse and shows Survey's grey bar over 'Opening <name>…'", () => {
    const { container } = render(<WalkthroughLoading name="West Wing Plan.pdf" />);

    expect(screen.getByText("Opening West Wing Plan…")).toBeTruthy();
    const progress = screen.getByTestId("walkthrough-loading-progress");
    expect(progress.getAttribute("role")).toBe("status");
    expect(progress.querySelector(".quiet-loading-bar")).toBeTruthy();
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });

  it("keeps the bottom bar's room on a phone, so nothing moves up when the bar comes", () => {
    const held = () => (
      <PhoneWalkFrameProvider value={{ onBack: () => {}, onRename: () => {}, user: null }}>
        <WalkthroughLoading name="Plan.pdf" />
      </PhoneWalkFrameProvider>
    );
    phone.on = true;
    const view = render(held());
    expect(screen.getByTestId("phone-opening-bar")).toBeTruthy();
    view.unmount();
    phone.on = false;
    render(held());
    expect(screen.queryByTestId("phone-opening-bar")).toBeNull();
  });
});
