// @vitest-environment jsdom
// KAL-1001: Make available offline in a browser turns the desktop app's
// machinery on, and the last copy removed turns it off again.
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { desktopHooks, type KeptCopy } from "./desktop-app";
import {
  KEPT_ACCOUNT,
  keepOnlyBrowserAccount,
  keepsWalksHere,
  listOfflineCopies,
  makeAvailableOffline,
  removeOfflineCopy,
  setKeptCopies,
  useOfflineCopies,
} from "./offline-copies";

const bootstrap = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/spa/load-bootstrap", () => ({ loadBootstrap: bootstrap.load }));

const registration = { active: Object.assign(new EventTarget(), { state: "activated" }), unregister: vi.fn(async () => true) };
const register = vi.fn(async () => registration);
const dropped: string[] = [];
const machine = { keep: vi.fn(), remove: vi.fn(), list: vi.fn(async () => [] as KeptCopy[]) };
const state = (id: string) => renderHook(() => useOfflineCopies()).result.current.get(id) ?? null;

beforeEach(() => {
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: Object.assign(new EventTarget(), { register, getRegistration: async () => registration }),
  });
  vi.stubGlobal("caches", {
    keys: async () => ["walkthru-kept-walks", "kalvoe-desktop-files:1", "someone-elses"],
    delete: async (name: string) => { dropped.push(name); return true; },
    open: async () => ({ match: async () => undefined, put: async () => undefined }),
  });
  bootstrap.load.mockResolvedValue({ user: { id: "me" } });
  machine.keep.mockResolvedValue(true);
  machine.remove.mockResolvedValue(true);
  desktopHooks.copies = machine;
});
afterEach(async () => {
  setKeptCopies([]);
  await keepOnlyBrowserAccount(null);
  delete desktopHooks.copies;
  dropped.length = 0;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("starts the site's worker, keeps the walk whole, and says so only then", async () => {
  let finish = (_: boolean) => {};
  machine.keep.mockReturnValueOnce(new Promise<boolean>((resolve) => { finish = resolve; }));
  const done = makeAvailableOffline("me", "w1");
  // It loads a file first, which takes longer than the usual second on a busy computer.
  await vi.waitFor(() => expect(machine.keep).toHaveBeenCalledWith("w1"), { timeout: 4000 });
  expect(register).toHaveBeenCalledWith("/desktop-sw.js", { updateViaCache: "none" });
  expect(state("w1")).toBe("saving");
  finish(true);
  expect(await done).toBe(true);
  expect(state("w1")).toBe("kept");
  expect(keepsWalksHere()).toBe(true);
  expect(window.localStorage.getItem(KEPT_ACCOUNT)).toContain("me");
});

it("leaves nothing behind when the first walk could not be kept", async () => {
  machine.keep.mockResolvedValueOnce(false);
  expect(await makeAvailableOffline("me", "w1")).toBe(false);
  expect(state("w1")).toBeNull();
  expect(keepsWalksHere()).toBe(false);
  expect(registration.unregister).toHaveBeenCalled();
});

it("keeps a copy that holds unsent work, and removing the last one stops the worker", async () => {
  await makeAvailableOffline("me", "w1");
  machine.remove.mockResolvedValueOnce(false);
  expect(await removeOfflineCopy("w1")).toBe("unsent");
  expect(state("w1")).toBe("kept");
  expect(await removeOfflineCopy("w1")).toBe("removed");
  expect(keepsWalksHere()).toBe(false);
  expect(registration.unregister).toHaveBeenCalled();
  expect(dropped).toContain("kalvoe-desktop-files:1");
  expect(dropped).not.toContain("someone-elses");
});

it("never keeps walks for an account that is not the one signed in", async () => {
  bootstrap.load.mockResolvedValueOnce({ user: { id: "someone" } });
  expect(await makeAvailableOffline("me", "w1")).toBe(false);
  expect(keepsWalksHere()).toBe(false);
  // The worker it had started for that is gone too.
  expect(registration.unregister).toHaveBeenCalled();
});

it("stops when another account signs in", async () => {
  await makeAvailableOffline("me", "w1");
  await keepOnlyBrowserAccount("me");
  expect(keepsWalksHere()).toBe(true);
  await keepOnlyBrowserAccount("other");
  expect(keepsWalksHere()).toBe(false);
  expect(state("w1")).toBeNull();
});

it("lists what is kept for Settings, and starts nothing where nothing is", async () => {
  delete desktopHooks.copies;
  expect(await listOfflineCopies()).toEqual([]);
  desktopHooks.copies = machine;
  machine.list.mockResolvedValue([{ id: "w1", name: "Lobby", bytes: 10, waiting: false }]);
  await makeAvailableOffline("me", "w1");
  expect((await listOfflineCopies()).map(({ name }) => name)).toEqual(["Lobby"]);
});
