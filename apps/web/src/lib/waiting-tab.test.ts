// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { openWaitingTab } from "./waiting-tab";

afterEach(() => vi.restoreAllMocks());

it("says what it waits for", () => {
  const page = document.implementation.createHTMLDocument();
  const tab = { opener: window, document: page };
  vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  expect(openWaitingTab("Survey", "Sending to Survey…")).toBe(tab);
  expect(page.title).toBe("Survey | Walkthru");
  expect(page.body.textContent).toBe("Sending to Survey…");
  expect(tab.opener).toBeNull();
});

it("still gives the tab when its page can't be written, and null when it was blocked", () => {
  const tab = { opener: window };
  const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  expect(openWaitingTab("Survey", "Sending to Survey…")).toBe(tab);
  open.mockReturnValue(null);
  expect(openWaitingTab("Survey", "Sending to Survey…")).toBeNull();
});
