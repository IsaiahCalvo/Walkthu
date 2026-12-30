// @vitest-environment jsdom
// On a phone the menu grew taller than the space under the header, which is
// drawn over it, so "Invite people or copy link…" and "Export PDF…" were out of reach.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ViewerShareMenu } from "./viewer-share-menu";

vi.mock("./pdf-print-item", () => ({ PdfPrintItem: () => <button type="button" role="menuitem"><svg aria-hidden="true" />Print…</button> }));
vi.mock("./share-modal", () => ({ ShareModal: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("keeps the phone's Share menu below the header", () => {
  vi.stubGlobal("innerHeight", 745);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this.tagName === "ASIDE" ? new DOMRect(0, 93, 36, 606) : new DOMRect(4, 620, 28, 28);
  });
  render(
    <aside data-testid="floor-rail-strip">
      <ViewerShareMenu walkthroughId="w1" title="Plan" floors={[]} activeFloorId={null} placement="rail" />
    </aside>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
  const menu = screen.getByRole("menu");
  expect(menu.style.bottom).toBe("97px");
  // 745 - 97 - 93 leaves 555; 8 of it is air under the header.
  expect(menu.style.maxHeight).toBe("547px");
  expect(menu.className).not.toContain("max-h-");
});
