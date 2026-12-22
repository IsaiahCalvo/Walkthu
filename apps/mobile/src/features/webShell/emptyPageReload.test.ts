import { describe, expect, it, vi } from "vitest";
import { EMPTY_PAGE_RELOAD_KEY, emptyPageReloadScript } from "./emptyPageReload";

function run(hasRoot: boolean, store: Map<string, string>) {
  const reload = vi.fn();
  const sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  };
  const document = { getElementById: (id: string) => (hasRoot && id === "root" ? {} : null) };
  new Function("document", "sessionStorage", "location", emptyPageReloadScript)(document, sessionStorage, { reload });
  return reload;
}

describe("emptyPageReloadScript", () => {
  it("reloads an empty page at most twice in a row", () => {
    const store = new Map<string, string>();
    expect(run(false, store)).toHaveBeenCalledTimes(1);
    expect(run(false, store)).toHaveBeenCalledTimes(1);
    expect(run(false, store)).not.toHaveBeenCalled();
  });

  it("leaves a page with the app alone and resets the count", () => {
    const store = new Map<string, string>([[EMPTY_PAGE_RELOAD_KEY, "2"]]);
    expect(run(true, store)).not.toHaveBeenCalled();
    expect(store.has(EMPTY_PAGE_RELOAD_KEY)).toBe(false);
    expect(run(false, store)).toHaveBeenCalledTimes(1);
  });
});
