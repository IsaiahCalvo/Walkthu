import { describe, expect, it, vi } from "vitest";
import { keepHomePage, lastHomeAddress, restoreHomePage } from "./last-home-page";

function memory(start?: string) {
  let value: string | null = start ?? null;
  return { getItem: () => value, setItem: (_key: string, next: string) => { value = next; } };
}

function win(address: string) {
  const url = new URL(address, "https://walkthru.test");
  const replaceState = vi.fn();
  return {
    replaceState,
    at: { location: { pathname: url.pathname, search: url.search, hash: url.hash }, history: { state: null, replaceState } } as unknown as Pick<Window, "location" | "history">,
  };
}

describe("Home opens on the page you left", () => {
  it("keeps each page, and Settings never replaces it", () => {
    const store = memory();
    expect(lastHomeAddress(store)).toBe("/");
    keepHomePage("projects", store);
    keepHomePage("settings", store);
    expect(lastHomeAddress(store)).toBe("/?section=projects");
    keepHomePage("home", store);
    expect(lastHomeAddress(store)).toBe("/");
  });

  it("goes there on a fresh start at plain /", () => {
    const { at, replaceState } = win("/");
    restoreHomePage(at, memory("templates"));
    expect(replaceState).toHaveBeenCalledWith(null, "", "/?section=templates");
    const phone = win("/?nativeShell=expo");
    restoreHomePage(phone.at, memory("projects"));
    expect(phone.replaceState).toHaveBeenCalledWith(null, "", "/?nativeShell=expo&section=projects");
  });

  it("leaves an address that asks for something, and an unknown page, alone", () => {
    for (const address of ["/?project=p1", "/?section=library", "/?code=abc", "/#access_token=x", "/walkthroughs/w1", "/try"]) {
      const { at, replaceState } = win(address);
      restoreHomePage(at, memory("projects"));
      expect(replaceState, address).not.toHaveBeenCalled();
    }
    const { at, replaceState } = win("/");
    restoreHomePage(at, memory("gone-page"));
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("works with storage blocked", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(() => keepHomePage("projects", blocked)).not.toThrow();
    expect(lastHomeAddress(blocked)).toBe("/");
  });
});
