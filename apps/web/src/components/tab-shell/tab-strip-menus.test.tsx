// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { takeWalkExportAsk } from "@/lib/walk-export-request";
import { TabStrip } from "./tab-strip";
import type { TabId } from "./tab-state";

const tabs: TabId[] = [
  { kind: "home" },
  { kind: "walkthrough", walkthroughId: "a", name: "Lobby" },
  { kind: "walkthrough", walkthroughId: "b", name: "Roof" },
];

function renderStrip(list = tabs) {
  const onCloseTabs = vi.fn();
  const onActivateWalkthrough = vi.fn();
  render(
    <TabStrip
      state={{ tabs: list, activeIndex: 1 }}
      actions={{ openWalkthrough: vi.fn(), closeTab: vi.fn(), setActive: vi.fn(), reorderTabs: vi.fn() }}
      onCloseTabs={onCloseTabs}
      user={{ id: "u", email: "t@example.com", displayName: "Tester" }}
      isNightly={false}
      onActivateHome={vi.fn()}
      onActivateWalkthrough={onActivateWalkthrough}
    />,
  );
  return { onCloseTabs, onActivateWalkthrough };
}

const openMenu = (name: string) => {
  fireEvent.contextMenu(screen.getByText(name), { clientX: 40, clientY: 20 });
  return screen.getByRole("menu", { name: `${name} tab` });
};

afterEach(cleanup);

describe("the tab right click menu", () => {
  it("has Survey's rows in Survey's order", () => {
    renderStrip();
    const menu = openMenu("Roof");
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((row) => row.textContent)).toEqual([
      "Close tab",
      "Close other tabs",
      "Close all tabs",
      "Export",
      "Rename document",
    ]);
  });

  it("closes the others and keeps its own tab", () => {
    const { onCloseTabs } = renderStrip();
    openMenu("Roof");
    fireEvent.click(screen.getByRole("menuitem", { name: "Close other tabs" }));
    expect(onCloseTabs).toHaveBeenCalledWith(["a"]);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("can't close others when there are none", () => {
    renderStrip(tabs.slice(0, 2));
    openMenu("Lobby");
    expect(screen.getByRole("menuitem", { name: "Close other tabs" })).toHaveProperty("disabled", true);
  });

  it("brings the document forward and asks for its export menu", () => {
    const { onActivateWalkthrough } = renderStrip();
    openMenu("Roof");
    fireEvent.click(screen.getByRole("menuitem", { name: "Export" }));
    expect(onActivateWalkthrough).toHaveBeenCalledWith("b", 2);
    expect(takeWalkExportAsk("a")).toBe(false);
    expect(takeWalkExportAsk("b")).toBe(true);
    expect(takeWalkExportAsk("b")).toBe(false);
  });

  it("opens the name for typing on Rename document", () => {
    renderStrip();
    openMenu("Roof");
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename document" }));
    expect(screen.getByDisplayValue("Roof")).toBeTruthy();
  });
});

describe("the tab keys", () => {
  it("steps to the next open document and wraps round, as Survey", () => {
    const { onActivateWalkthrough } = renderStrip();
    fireEvent.keyDown(document.body, { code: "BracketRight", key: "}", altKey: true, shiftKey: true });
    expect(onActivateWalkthrough).toHaveBeenLastCalledWith("b", 2);
    fireEvent.keyDown(document.body, { code: "BracketLeft", key: "{", altKey: true, shiftKey: true });
    expect(onActivateWalkthrough).toHaveBeenCalledTimes(2);
  });
});
