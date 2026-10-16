// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PortalToPageWrapper } from "./page-wrapper-portal";

const wrappers: HTMLElement[] = [];

function appendPage(key: string) {
  const page = document.createElement("div");
  page.dataset.pageKey = key;
  document.body.append(page);
  wrappers.push(page);
  return page;
}

function portal(floorId = "floor-1", pageIndex = 0) {
  return (
    <PortalToPageWrapper floorId={floorId} pageIndex={pageIndex}>
      <button type="button">Fixture pin</button>
    </PortalToPageWrapper>
  );
}

describe("PortalToPageWrapper", () => {
  beforeEach(() => {
    // jsdom lacks CSS.escape; preserve the selector escaping used by the browser.
    vi.stubGlobal("CSS", {
      escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, "\\$&"),
    });
  });

  afterEach(() => {
    cleanup();
    wrappers.splice(0).forEach((page) => page.remove());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("mounts into an already committed page without waiting for a visual frame", () => {
    const page = appendPage("floor-1:0");
    render(portal());

    expect(within(page).getByRole("button", { name: "Fixture pin" })).toBeInTheDocument();
  });

  it("finds a page appended after mount using the real frame scheduler", async () => {
    render(portal());
    expect(screen.queryByRole("button", { name: "Fixture pin" })).toBeNull();

    const page = appendPage("floor-1:0");
    await waitFor(() => {
      expect(within(page).getByRole("button", { name: "Fixture pin" })).toBeInTheDocument();
    });
  });

  it("withdraws content when its page disappears", async () => {
    const page = appendPage("floor-1:0");
    render(portal());
    const pin = within(page).getByRole("button", { name: "Fixture pin" });

    page.remove();
    await waitFor(() => expect(page).not.toContainElement(pin));
    expect(screen.queryByRole("button", { name: "Fixture pin" })).toBeNull();
  });

  it("reanchors after a wrapper is replaced without duplicating the pin", async () => {
    const oldPage = appendPage("floor-1:0");
    render(portal());
    expect(within(oldPage).getByRole("button", { name: "Fixture pin" })).toBeInTheDocument();

    oldPage.remove();
    const newPage = appendPage("floor-1:0");
    await waitFor(() => {
      expect(within(newPage).getByRole("button", { name: "Fixture pin" })).toBeInTheDocument();
      expect(oldPage).toBeEmptyDOMElement();
    });
    expect(screen.getAllByRole("button", { name: "Fixture pin" })).toHaveLength(1);
  });

  it("moves only to the exact new floor/page scope", () => {
    const first = appendPage("floor-1:0");
    const otherPage = appendPage("floor-1:1");
    const otherFloor = appendPage("floor-2:1");
    const { rerender } = render(portal());
    expect(within(first).getByRole("button", { name: "Fixture pin" })).toBeInTheDocument();

    rerender(portal("floor-2", 1));
    expect(first).toBeEmptyDOMElement();
    expect(otherPage).toBeEmptyDOMElement();
    expect(within(otherFloor).getByRole("button", { name: "Fixture pin" })).toBeInTheDocument();
  });

  it("cancels its actual outstanding frame and removes content on unmount", () => {
    const page = appendPage("floor-1:0");
    const request = vi.spyOn(globalThis, "requestAnimationFrame");
    const cancel = vi.spyOn(globalThis, "cancelAnimationFrame");
    const { unmount } = render(portal());
    const outstanding = request.mock.results.at(-1)?.value;
    expect(typeof outstanding).toBe("number");

    unmount();
    expect(cancel).toHaveBeenCalledWith(outstanding);
    expect(page).toBeEmptyDOMElement();
  });
});
