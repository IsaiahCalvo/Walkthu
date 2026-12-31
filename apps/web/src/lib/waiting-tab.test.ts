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

it("says so when Walkthru's page goes before the tab has its address (KAL-1054)", () => {
  const page = document.implementation.createHTMLDocument();
  const tab = { opener: window, document: page, closed: false, location: { href: "about:blank" } };
  vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  openWaitingTab("Survey", "Sending to Survey…");
  tab.location.href = "https://survey.example";
  window.dispatchEvent(new Event("pagehide"));
  expect(page.body.textContent).toBe("Sending to Survey…");
  tab.location.href = "about:blank";
  window.dispatchEvent(new Event("pagehide"));
  expect(page.body.textContent).toContain("Walkthru was closed");
});
