// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

import { AvatarMenu } from "./avatar-menu";

const user = { id: "u1", email: "person@example.com", displayName: "Pat" };

afterEach(() => {
  cleanup();
  mockPush.mockReset();
  window.localStorage.clear();
  vi.unstubAllEnvs();
});

describe("AvatarMenu", () => {
  it("offers Survey's Nightly when the suite flag is on in Nightly", () => {
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
    window.localStorage.setItem("walkthrough.flag.suite", "1");
    render(<AvatarMenu user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "User menu" }));
    const link = screen.getByRole("menuitem", { name: /Open Survey/ });
    expect(link.getAttribute("href")).toBe("https://surveytool-nightly.vercel.app");
  });

  it("hides the Survey link while the suite flag is off", () => {
    window.localStorage.setItem("walkthrough.flag.suite", "0");
    render(<AvatarMenu user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "User menu" }));
    expect(screen.queryByRole("menuitem", { name: /Open Survey/ })).toBeNull();
  });

  it("gives the User menu button a 44px touch target on phone and coarse-pointer devices (#405)", () => {
    render(<AvatarMenu user={user} />);
    const button = screen.getByRole("button", { name: "User menu" });
    expect(button.className).toContain("pointer-coarse:h-11");
    expect(button.className).toContain("pointer-coarse:w-11");
    expect(button.className).toContain("pointer-coarse:min-h-[44px]");
    expect(button.className).toContain("pointer-coarse:min-w-[44px]");
    expect(button.className).toContain("max-md:h-11");
    expect(button.className).toContain("max-md:w-11");
    expect(button.className).toContain("max-md:min-h-[44px]");
    expect(button.className).toContain("max-md:min-w-[44px]");
  });

  it("switches to the Home tab and opens Settings when Settings is chosen (#371)", () => {
    const onOpenSettings = vi.fn();
    render(<AvatarMenu user={user} onOpenSettings={onOpenSettings} />);
    fireEvent.click(screen.getByRole("button", { name: "User menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Settings" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith("/?section=settings");
  });
});
