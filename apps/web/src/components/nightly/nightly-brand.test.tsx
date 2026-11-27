// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NightlyBrand } from "./nightly-brand";

describe("NightlyBrand", () => {
  it("keeps the top stripe visible everywhere and hides the centered pill over tabs on narrow screens (#426)", () => {
    const { container } = render(<NightlyBrand />);

    const stripe = container.querySelector('[aria-hidden="true"]');
    expect(stripe).not.toBeNull();
    expect(stripe?.className).toContain("h-[3px]");
    expect(stripe?.className).not.toContain("max-sm:hidden");
    expect(stripe?.className).not.toContain("max-md:hidden");

    const badge = screen.getByRole("note", { name: /nightly/i });
    expect(badge.textContent).toBe("Nightly");
    // Desktop centered placement remains intact.
    expect(badge.className).toContain("fixed");
    expect(badge.className).toContain("left-1/2");
    expect(badge.className).toContain("-translate-x-1/2");
    // Phone/narrow screens hide the centered pill when the tab strip or an open
    // walkthrough tab sits under the middle of the top bar.
    expect(badge.className).toContain(
      "max-sm:[html:has([data-testid=tab-strip])_&]:hidden",
    );
    expect(badge.className).toContain(
      "max-md:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden",
    );
    expect(badge.className).toContain(
      "[@media(max-height:640px)]:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden",
    );
  });
});
