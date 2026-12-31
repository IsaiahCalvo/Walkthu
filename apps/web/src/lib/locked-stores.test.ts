import { expect, it } from "vitest";
import { takeLockedStoresAway } from "./locked-stores";

it("a store that may not be read counts as none, and the others stay", () => {
  const caches = {};
  const win = {
    caches,
    get indexedDB(): IDBFactory {
      throw new DOMException("Access is denied for this document.", "SecurityError");
    },
    get localStorage(): Storage {
      throw new DOMException("Access is denied for this document.", "SecurityError");
    },
  } as unknown as Window;
  takeLockedStoresAway(win);
  expect(win.indexedDB).toBeUndefined();
  expect(win.localStorage).toBeUndefined();
  expect(win.caches).toBe(caches);
});
