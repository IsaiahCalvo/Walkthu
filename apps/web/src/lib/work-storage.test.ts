// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clearDraft, readDraft, writeDraft } from "@/components/viewer/pin-layer/pin-draft-persistence";
import { createLocalRows } from "@/lib/local-rows";
import { NO_ROOM_NOTE, workStorage } from "@/lib/work-storage";

const real = Storage.prototype.setItem;
let room = Infinity;
const toasts: string[] = [];
const onToast = (event: Event) => toasts.push((event as CustomEvent<{ message: string }>).detail.message);
const asksToStay = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

beforeEach(() => {
  localStorage.clear();
  toasts.length = 0;
  room = Infinity;
  window.addEventListener("app-toast", onToast);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
    const used = Object.keys(this).reduce((sum, name) => sum + name.length + (name === key ? 0 : this.getItem(name)!.length), 0);
    if (used + value.length > room) throw new DOMException("full", "QuotaExceededError");
    real.call(this, key, value);
  });
});
afterEach(() => {
  for (const key of workStorage.keys()) workStorage.removeItem(key);
  window.removeEventListener("app-toast", onToast);
  vi.restoreAllMocks();
});

it("takes the app's own copies away before it gives up on work (KAL-1048)", () => {
  localStorage.setItem("walkthru.home.data.v1:me", "x".repeat(500));
  localStorage.setItem("walkthru:layers:one", "mine");
  room = 560;
  writeDraft("walkthrough:one:notes", "typed with no internet");
  expect(localStorage.getItem("walkthrough:one:notes")).toBe("typed with no internet");
  expect(localStorage.getItem("walkthru.home.data.v1:me")).toBeNull();
  expect(localStorage.getItem("walkthru:layers:one")).toBe("mine");
  expect(toasts).toEqual([]);
  expect(asksToStay()).toBe(false);
});

it("holds what doesn't fit while the page is open, and says so", () => {
  localStorage.setItem("someone-elses", "x".repeat(100));
  room = 100;
  const rows = createLocalRows<{ id: string }>({
    prefix: "walkthru:pending-nodes:",
    idOf: ({ id }) => id,
    isRow: (value): value is { id: string } => Boolean(value),
  });
  expect(rows.change("one", (list) => [...list, { id: "a" }])).toBe(true);
  writeDraft("walkthrough:one:notes", "typed");
  expect(rows.list("one")).toEqual([{ id: "a" }]);
  expect(readDraft("walkthrough:one:notes")).toBe("typed");
  expect(toasts).toEqual([NO_ROOM_NOTE]);
  expect(asksToStay()).toBe(true);

  rows.change("one", () => []);
  clearDraft("walkthrough:one:notes");
  expect(workStorage.keys()).toEqual(["someone-elses"]);
  expect(asksToStay()).toBe(false);
});
