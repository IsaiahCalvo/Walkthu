// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

import { AvatarMenu } from "./avatar-menu";

const user = { id: "u1", email: "person@example.com", displayName: "Pat" };

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllEnvs();
});

function classes(el: HTMLElement): string[] {
  return el.className.split(/\s+/).filter(Boolean);
}

describe("AvatarMenu rows (#600)", () => {
  it("set every row on the suite's 16px line", () => {
    vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
    window.localStorage.setItem("walkthrough.flag.suite", "1");
    render(<AvatarMenu user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "User menu" }));
    const rows = screen.getAllByRole("menuitem");
    expect(rows.length).toBe(3);
    for (const row of rows) {
      const list = classes(row);
      expect(list).toContain("menu-row");
      expect(list).toContain("leading-4");
      expect(list.some((c) => /^leading-(?!4$)/.test(c))).toBe(false);
    }
  });

  it("keep one-line rows 28px tall with the words centred", () => {
    render(<AvatarMenu user={user} />);
    fireEvent.click(screen.getByRole("button", { name: "User menu" }));
    for (const name of ["Settings", "Sign out"]) {
      const list = classes(screen.getByRole("menuitem", { name }));
      expect(list).toEqual(expect.arrayContaining(["h-7", "flex", "items-center"]));
      expect(list).not.toContain("block");
    }
  });
});
