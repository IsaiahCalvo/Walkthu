// @vitest-environment jsdom

// Send to Survey and Send to Plot shared one plain arrow, which breaks the
// suite rule "two things never share an icon". Each now shows the app it
// goes to (SUITE-RULES "One icon for one thing").

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WalkthroughCardMenu } from "./walkthrough-card-menu";

afterEach(cleanup);

it("gives each card menu row its own icon, and Send to rows their app's icon", () => {
  render(
    <WalkthroughCardMenu
      menu={{ walkthroughId: "w", x: 10, y: 10, touch: false }}
      onAction={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const icon = (name: string) => screen.getByRole("menuitem", { name }).querySelector("svg");
  expect(icon("Send to Survey")?.getAttribute("data-icon")).toBe("clipboard-check");
  expect(icon("Send to Plot")?.getAttribute("data-icon")).toBe("drafting-compass");

  const drawn = screen.getAllByRole("menuitem").map((item) => item.querySelector("svg")?.innerHTML);
  expect(new Set(drawn).size).toBe(drawn.length);
});
